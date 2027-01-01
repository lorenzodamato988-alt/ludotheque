// La fiche d'un article : on regarde d'abord, « Modifier » ouvre le formulaire (comme sur Android)
import { esc, KIND_GAME, kindIcon, regionChip, priceValue, formatEuro, toast } from './util.js';
import { store, coverSrc, storeCover, hidePrices } from './store.js';
import { registerView, setBar, go, back, refresh, sheet } from './ui.js';
import { setForPlatform, matchSet } from './data.js';
import { findHit, imageTypesOf, mediaUrl, fetchBlob, systemFor, relayReady, tgdbCover, canTgdb } from './ss.js';
import { openManual } from './edit.js';
import { gainOf } from './filters.js';
import { shareDialog } from './share.js';

const GOOD = ['Neuf', 'Comme neuf', 'Très bon'], MID = ['Bon', 'Moyen'];
const tone = s => (GOOD.includes(s) ? 'good' : MID.includes(s) ? 'mid' : s === 'Abîmé' ? 'bad' : '');

registerView('fiche', async ({ id }, main) => {
  const g = store.byId(id);
  if (!g) { setBar('Fiche'); main.innerHTML = '<div class="card">Cet article n\'existe plus.</div>'; return; }
  setBar(`${kindIcon(g.kind)} ${esc(g.kind)}`);
  const isGame = g.kind === KIND_GAME;
  const set = isGame ? await setForPlatform(g.platform) : null;
  const sg = set && matchSet(set, g.title);
  const src = await coverSrc(g);
  const chips = [
    g.wishlist && '🎯 Liste de souhaits', g.region && '🌍 ' + (regionChip(g.region) === 'Autre' ? g.region : regionChip(g.region)),
    g.condition && (g.condition === 'Complet (boîte + notice)' ? '✅ Complet (CIB)' : g.condition), g.edition && '🎨 ' + g.edition,
    g.genre, g.players && `👥 ${g.players} joueur${g.players.trim() === '1' ? '' : 's'}`,
    sg && `🏆 Full set n° ${sg.n} / ${set.games.length}`, g.model && '🏷️ ' + g.model,
  ].filter(Boolean);
  const noPart = !g.boxState && !g.manualState && !g.mediaState;
  const p = priceValue(g.price), paid = priceValue(g.paid), gain = gainOf(g);
  const part = (icon, label, s) => `<div class="part ${tone(s)}"><div class="pi">${icon}</div><div>${label}</div><b>${esc(s || 'Non précisé')}</b></div>`;
  const right = g.wishlist ? (sg && sg.price != null ? `<div class="small muted">Cote indicative</div><b>${formatEuro(sg.price)}</b>` : '')
    : paid != null ? `<div class="small muted">Payé ${formatEuro(paid)}</div>${gain != null ? `<b class="gain ${gain < 0 ? 'bad' : 'good'}">${gain < 0 ? '-' : '+'}${formatEuro(Math.abs(gain))}</b>` : ''}` : '';
  const ss = isGame && !!systemFor(g.platform);
  main.innerHTML = `<div class="card fiche"><div class="hero ${src ? '' : 'empty'}">${src ? `<img class="blur" src="${esc(src)}" alt=""><div class="shade"></div>
      <div class="front"><img src="${esc(src)}" alt="${esc(g.title)}">${g.steelbook ? '<span class="badge">STEEL</span>' : ''}</div>` : `<span>${kindIcon(g.kind)}</span>${g.steelbook ? '<span class="badge">STEEL</span>' : ''}`}</div>
    <div class="body"><div><div class="ft">${esc(g.title)}</div><div class="accent"><b>${esc([g.platform, g.year].filter(Boolean).join('  •  '))}</b></div></div>
      ${chips.length ? `<div class="pills">${chips.map(c => `<span>${esc(c)}</span>`).join('')}</div>` : ''}
      ${isGame && !(g.wishlist && noPart) ? `<div class="parts">${part('📦', 'Boîte', g.boxState)}${part('📖', 'Notice', g.manualState)}${part('💾', 'Jeu', g.mediaState)}</div>` : ''}
      ${hidePrices() ? '<div class="pricebox"><div><div class="small muted">Cote indicative</div><div class="pv">•••• €</div></div></div>' : `<div class="pricebox"><div class="grow"><div class="small muted">${g.wishlist ? 'Mon prix max' : 'Cote indicative'}</div>
        <div class="pv ${p == null ? 'no' : ''}">${p == null ? (g.wishlist ? 'Non fixé' : 'Pas de cote') : formatEuro(p)}</div></div><div style="text-align:right">${right}</div></div>`}
      <div class="rounds"><button id="img"><i>🖼️</i>Image</button>${ss ? '<button id="man"><i>📖</i>Notice</button>' : ''}
        ${g.wishlist ? '' : `<button id="trade" class="${g.forTrade ? 'on' : ''}"><i>🔁</i>${g.forTrade ? 'À échanger' : 'Échanger'}</button>`}<button id="share"><i>📤</i>Partager</button></div>
      ${g.notes ? `<div class="notes">📝 ${esc(g.notes)}</div>` : ''}</div></div>
    <div class="editbar"><button class="btn block" id="edit">✏️ Modifier</button></div>`;
  const $ = x => main.querySelector('#' + x);
  // Vieux lien d'image qui ne répond plus : la fiche fait comme s'il n'y avait pas d'image
  let broken = false;
  const front = main.querySelector('.front img');
  if (front) {
    front.onerror = () => {
      broken = true;
      const h = main.querySelector('.hero');
      h.classList.add('empty');
      h.innerHTML = `<span>${kindIcon(g.kind)}</span>${g.steelbook ? '<span class="badge">STEEL</span>' : ''}`;
    };
  }
  $('edit').onclick = () => go('edit', { id: g.id });
  $('share').onclick = () => shareDialog(g.wishlist ? '🎯 Je recherche – Ma Ludothèque' : g.forTrade ? '🔁 À échanger – Ma Ludothèque' : '🎮 Dans ma collection – Ma Ludothèque', [g], g.wishlist ? 'Montrer mon prix max' : 'Montrer la cote');
  if ($('trade')) $('trade').onclick = async () => { g.forTrade = !g.forTrade; await store.save(g); toast(g.forTrade ? 'Ajouté à tes articles à échanger' : 'Retiré de tes articles à échanger'); refresh(); };
  if ($('man')) $('man').onclick = async () => { $('man').disabled = true; await openManual(g.title, g.platform, g.region); if ($('man')) $('man').disabled = false; };
  $('img').onclick = () => pickImage(g, broken);
});

const fill = (g, i) => { ['year', 'genre', 'players'].forEach(k => { if (!g[k] && i[k]) g[k] = i[k]; }); };
const still = g => store.byId(g.id);

/** Image : celles de ScreenScraper au choix, sinon TheGamesDB, sinon une photo. */
async function pickImage(g, broken) {
  const isGame = g.kind === KIND_GAME;
  let hit = null, box = null, why = '';
  if (isGame && relayReady() && systemFor(g.platform)) {
    toast('Recherche des images…');
    try { hit = await findHit(g.title, g.platform); if (!imageTypesOf(hit).length) hit = null; } catch (e) { why = e.message; }
  }
  if (!hit && isGame && relayReady() && canTgdb(g.platform)) {
    toast('Recherche de la jaquette…');
    try { box = await tgdbCover(g.title, g.platform); } catch (e) { /* on propose la photo */ }
    if (!still(g)) return;
    // Pas d'image (ou lien mort) : la jaquette se met toute seule. Sinon on la propose, sans rien remplacer.
    if (box && (!g.coverUrl || broken)) { await storeCover(g, box.blob); fill(g, box.info); await store.save(g); toast('Jaquette trouvée ✅'); refresh(); return; }
  }
  const types = hit ? imageTypesOf(hit) : [];
  const boxUrl = box ? URL.createObjectURL(box.blob) : '';
  sheet(`<h2>🖼️ ${hit || box ? 'Choisis l\'image' : 'Ajoute une photo'}</h2>
    ${hit ? `<div class="thumbs">${types.map(([t, label]) => `<button data-t="${t}"><img src="${esc(mediaUrl(hit, t, g.region, true))}" alt="" loading="lazy"><div class="small">${label}</div></button>`).join('')}</div>`
    : box ? `<div class="thumbs"><button id="bx"><img src="${boxUrl}" alt=""><div class="small">📦 Boîte (TheGamesDB)</div></button></div>`
    : `<p class="muted small">${isGame ? 'Pas d\'image trouvée en ligne pour ce jeu.' : 'Prends-la en photo, ou choisis une image.'}${why ? ' ' + esc(why) : ''}</p>`}
    <label class="menu-btn" style="margin-top:10px"><span class="e">📷</span>Ma photo<input type="file" id="ph" accept="image/*" hidden></label>`, (el, close) => {
    const save = async (blob, i = {}) => { await storeCover(g, blob); fill(g, i); await store.save(g); refresh(); };
    el.querySelector('#ph').onchange = async e => { const f = e.target.files[0]; close(); if (f) await save(f); };
    const bx = el.querySelector('#bx'); if (bx) bx.onclick = async () => { close(); await save(box.blob, box.info); };
    el.querySelectorAll('[data-t]').forEach(b => {
      b.onclick = async () => { close(); toast('Téléchargement…'); try { await save(await fetchBlob(mediaUrl(hit, b.dataset.t, g.region)), hit); } catch (e) { toast(e.message); } };
    });
  });
}

export const openItem = (id, replace = false) => go('fiche', { id }, replace);
export { back };
