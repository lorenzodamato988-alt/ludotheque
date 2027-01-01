// Scan en rafale ⚡ : la caméra reste ouverte, les recherches se font pendant ce temps (comme sur Android)
import { esc, newGame, uuid, norm, toast, KIND_GAME, KIND_CONSOLE, kindIcon, priceText } from './util.js';
import { store, storeCover, coverSrc, dropCover, rememberedTitle, rememberedProduct, rememberProduct, rememberBarcode, alreadyOwned } from './store.js';
import { DB, Settings } from './db.js';
import { registerView, setBar, go, back, sheet, ask, onLeave, current } from './ui.js';
import { allPlatforms, setForPlatform, matchSet, setRef } from './data.js';
import { startScan } from './scan.js';
import { findCover, upcRaw, relayReady } from './ss.js';
import { splitPlatform } from './add.js';
import { party, partyOn, wishFor, countWish } from './ludo.js';

const PER_MINUTE = 6, WINDOW = 62000;
let items = null, working = false, pausing = false, calls = [];

export function burstItems() {
  if (!items) items = Settings.get('burst', []);
  return items;
}
const keep = () => Settings.set('burst', items);
const complete = it => !it.waiting && !!it.game.title && !!it.game.platform;
const alive = it => items.includes(it);
const redraw = () => { const c = current(); if (c && c.name === 'burst' && drawNow) drawNow(); };
let drawNow = null;

export function addCode(code) {
  burstItems();
  if (items.some(i => i.game.barcode === code)) return false;
  items.unshift({ game: newGame({ barcode: code }), waiting: true, sure: false, owned: false, checked: false, message: '' });
  keep(); redraw(); work();
  return true;
}
async function removeItem(it) {
  items = items.filter(x => x !== it); keep(); redraw();
  await DB.deleteImage(it.game.id); dropCover(it.game.id);
}

// ---------- Recherches, l'une après l'autre ----------
const ownedBy = code => store.games.find(g => !g.wishlist && g.barcode === code);
/** Faut-il interroger la base de codes-barres ? (non si le téléphone connaît déjà ce jeu) */
async function needsBase(g) {
  if (g.title || ownedBy(g.barcode) || await rememberedTitle(g.barcode)) return false;
  const p = await rememberedProduct(g.barcode);
  return !(p && p.title);
}
const pause = ms => new Promise(r => setTimeout(r, ms));

export async function work() {
  burstItems();
  if (working) return;
  working = true;
  try {
    for (;;) {
      const waiting = items.filter(i => i.waiting).reverse(); // les plus anciens d'abord
      if (!waiting.length) break;
      let next = null;
      for (const i of waiting) if (!(await needsBase(i.game))) { next = i; break; } // connus du téléphone : devant
      if (!next) {
        const now = Date.now();
        calls = calls.filter(t => now - t < WINDOW);
        if (calls.length >= PER_MINUTE) { if (!pausing) { pausing = true; redraw(); } await pause(1000); continue; }
        next = waiting[0];
      }
      if (pausing) { pausing = false; redraw(); }
      try { await resolve(next); } catch (e) {
        if (e.fast) { calls = Array(PER_MINUTE).fill(Date.now()); continue; }
        next.waiting = false; next.message = e.message || 'Erreur réseau';
      }
      keep(); redraw();
      await pause(150);
    }
  } finally { working = false; pausing = false; }
}

/** Même reconnaissance que le scan normal, sans rien demander. */
async function resolve(it) {
  const g = it.game, code = g.barcode, typed = !!g.title;
  it.message = '';
  if (!typed) {
    const mine = ownedBy(code);
    if (mine) {
      const { id, addedAt, coverUrl, ...rest } = mine;
      Object.assign(g, rest, { condition: '', boxState: '', manualState: '', mediaState: '', paid: '', notes: '', forTrade: true, coverUrl: coverUrl.startsWith('http') ? coverUrl : '' });
      Object.assign(it, { waiting: false, sure: true, owned: true, checked: false });
      const blob = await DB.getImage(mine.id);
      if (blob && !g.coverUrl && alive(it)) await storeCover(g, blob);
      return;
    }
    let raw = await rememberedTitle(code);
    if (!raw) {
      let p = await rememberedProduct(code);
      if (!(p && p.title)) {
        calls.push(Date.now());
        p = await upcRaw(code);
        if (p.title) await rememberProduct(code, p);
      }
      raw = p && p.title;
    }
    if (!raw) { it.waiting = false; it.message = 'Code-barres inconnu des bases.'; return; }
    const d = await splitPlatform(raw);
    g.title = d.title; g.platform = d.platform;
    if (/\bconsoles?\b/i.test(raw)) g.kind = KIND_CONSOLE;
  }
  let sure = typed || g.kind !== KIND_GAME;
  if (g.kind === KIND_GAME && g.platform && relayReady()) {
    try {
      const c = await findCover(g.title, g.platform, g.region);
      if (c && alive(it)) {
        sure = true;
        if (!typed && c.info.name) g.title = c.info.name;
        ['year', 'genre', 'players'].forEach(k => { if (c.info[k]) g[k] = c.info[k]; });
        if (c.blob) await storeCover(g, c.blob);
      }
    } catch (e) { /* pas de jaquette pour l'instant : le jeu reste ajoutable */ }
    const set = await setForPlatform(g.platform);
    const m = set && matchSet(set, g.title);
    if (m) { g.setRef = setRef(set, m); if (!g.price && m.price != null) g.price = priceText(m.price); }
  }
  it.owned = alreadyOwned(g);
  if (it.owned) g.forTrade = true;
  it.waiting = false; it.sure = sure; it.checked = complete(it) && !it.owned;
}

// ---------- Tout ajouter ----------
async function addChecked() {
  const chosen = items.filter(i => i.checked && complete(i));
  if (!chosen.length) return;
  const now = Date.now();
  const list = chosen.map((i, n) => ({ ...i.game, title: i.game.title.trim(), addedAt: now - n }));
  const wishes = [...new Set(list.map(wishFor).filter(Boolean))];
  await store.saveMany(list);
  for (const g of list) await rememberBarcode(g.barcode, g.title);
  for (const w of wishes) { countWish(); await store.remove(w.id); }
  items = items.filter(i => !chosen.includes(i)); keep();
  if (items.length) toast(`Encore ${items.length} dans la rafale : ＋ puis ⚡ pour finir`, 4000);
  back();
  const total = store.games.filter(g => !g.wishlist).length;
  if (partyOn()) party(list[0], { wishDone: wishes.length > 0, title: list.length > 1 ? `⚡ ${list.length} articles d'un coup` : '', count: list.length > 1 ? `Tu as maintenant ${total} articles` : '' });
  else toast(`${list.length} article(s) ajouté(s) ✅`);
}

// ---------- L'écran ----------
let audio = null;
function beep() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const o = audio.createOscillator(), v = audio.createGain();
    o.frequency.value = 1150; v.gain.value = 0.12;
    o.connect(v).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.12);
  } catch (e) { /* pas de son */ }
}

registerView('burst', async (_, main) => {
  burstItems(); work();
  setBar('⚡ Scan en rafale', [{ icon: '🗑️', label: 'Vider la liste', on: async () => {
    if (!items.length || !(await ask(`Vider la rafale ? ${items.length} article(s) pas encore ajoutés. Ta collection ne change pas.`, 'Vider', true))) return;
    for (const i of [...items]) await removeItem(i);
  } }]);
  main.innerHTML = `<div class="burst-cam" id="cam"><video id="v" muted playsinline></video><span id="msg">Vise le code-barres</span></div>
    <div class="row" style="margin-bottom:10px"><div class="big accent grow" id="count"></div><button class="btn ghost" id="cam2"></button></div>
    <div id="pz" class="small"></div><div id="list"></div>
    <div class="editbar"><button class="btn block" id="all"></button></div>`;
  const $ = id => main.querySelector('#' + id);
  let stop = null, on = true, lastAt = 0;
  try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* pas de son */ }

  const camera = async () => {
    $('cam2').textContent = on ? '✋ J\'ai fini de scanner' : '📷 Reprendre le scan';
    $('cam').hidden = !on;
    if (!on) { if (stop) stop(); stop = null; return; }
    try {
      const s = await startScan($('v'), t => {
        const code = t.trim();
        if (!/^\d{8,14}$/.test(code) || !main.isConnected) return;
        if (addCode(code)) { lastAt = Date.now(); $('msg').textContent = '✅ Scanné ! Au suivant…'; beep(); }
        else if (Date.now() - lastAt > 2500) $('msg').textContent = 'Celui-là est déjà dans la liste';
      }, true);
      if (!on || (current() || {}).name !== 'burst') s(); else stop = s;
    } catch (e) {
      $('cam').innerHTML = `<div class="nocam">📷 La caméra n'est pas disponible. Autorise l'appareil photo pour ce site, puis rouvre cette page.</div>`;
    }
  };
  onLeave(() => { on = false; drawNow = null; if (stop) stop(); stop = null; });
  $('cam2').onclick = () => { on = !on; camera(); };
  $('all').onclick = async () => { $('all').disabled = true; await addChecked(); };

  drawNow = () => {
    const ready = items.filter(i => i.checked && complete(i)).length;
    $('count').textContent = `${items.length} scanné${items.length > 1 ? 's' : ''}`;
    $('all').hidden = !items.length; $('all').disabled = !ready;
    $('all').textContent = ready ? `Tout ajouter (${ready})` : 'Rien de coché';
    $('pz').innerHTML = pausing ? '<p>⏳ La base de codes-barres accepte 6 recherches par minute. Continue de scanner, les noms arrivent tout seuls.</p>' : '';
    $('list').innerHTML = items.map((i, n) => {
      const g = i.game, ok = complete(i);
      const state = i.waiting ? '' : !g.title ? '✏️ À compléter : touche pour écrire son nom' : !g.platform ? '✏️ À compléter : touche pour choisir la console'
        : i.owned ? '⚠️ Tu l\'as déjà : coche pour un 2ᵉ exemplaire' : i.sure ? '✅ Reconnu' : '🔎 À vérifier : touche pour corriger';
      return `<div class="card item burst-row"><input type="checkbox" data-c="${n}" ${i.checked && ok ? 'checked' : ''} ${ok ? '' : 'disabled'} aria-label="Ajouter">
        <div class="cover" data-e="${n}" data-cv="${n}">${i.waiting ? '⏳' : g.title ? kindIcon(g.kind) : '❓'}</div>
        <div class="grow" data-e="${n}"><div class="title">${esc(g.title || (i.waiting ? 'Recherche…' : 'Jeu inconnu'))}</div>
          <div class="muted small">${esc([g.platform, g.year].filter(Boolean).join(' · ') || g.barcode)}</div>
          <div class="small"><b>${state}</b></div>${!i.waiting && wishFor(g) ? '<div class="small"><b>🎯 Il est dans tes souhaits !</b></div>' : ''}
          ${i.message && !g.title ? `<div class="small">${esc(i.message)} <button class="link" data-r="${n}">🔄 Réessayer</button></div>` : ''}</div>
        <button class="icon" data-x="${n}" aria-label="Retirer">✕</button></div>`;
    }).join('') || '<p>Passe tes jeux devant la caméra, l\'un après l\'autre. Ils s\'ajoutent ici, et tu les ranges tous à la fin.</p>';
    $('list').querySelectorAll('[data-cv]').forEach(async el => { const s = await coverSrc(items[+el.dataset.cv]?.game); if (s && el.isConnected) el.innerHTML = `<img src="${esc(s)}" alt="">`; });
    $('list').querySelectorAll('[data-c]').forEach(c => { c.onchange = () => { items[+c.dataset.c].checked = c.checked; keep(); drawNow(); }; });
    $('list').querySelectorAll('[data-x]').forEach(b => { b.onclick = () => removeItem(items[+b.dataset.x]); });
    $('list').querySelectorAll('[data-r]').forEach(b => { b.onclick = e => { e.stopPropagation(); const i = items[+b.dataset.r]; i.waiting = true; keep(); drawNow(); work(); }; });
    $('list').querySelectorAll('[data-e]').forEach(d => { d.onclick = () => { const i = items[+d.dataset.e]; if (!i.waiting) fix(i); }; });
  };
  drawNow();
  camera();
});

/** Compléter ou corriger : le nom et la console, le reste se cherche tout seul. */
async function fix(it) {
  const pf = await allPlatforms();
  sheet(`<h2>✏️ ${esc(it.game.title || 'Jeu à compléter')}</h2><p class="muted small">Code-barres : ${esc(it.game.barcode)}</p>
    <label class="f">Nom du jeu</label><input class="t" id="t" value="${esc(it.game.title)}" autocomplete="off">
    <label class="f">Console</label><input class="t" id="p" list="bpl" value="${esc(it.game.platform)}" autocomplete="off"><datalist id="bpl">${pf.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
    <p class="muted small">L'état, le prix payé et le reste se remplissent dans la fiche, après l'ajout.</p>
    <button class="btn block" id="ok">C'est bon</button>`, (el, close) => {
    el.querySelector('#ok').onclick = () => {
      const t = el.querySelector('#t').value.trim(), p = el.querySelector('#p').value.trim();
      if (!t) { toast('Écris le nom du jeu.'); return; }
      const same = norm(t) === norm(it.game.title) && p === it.game.platform;
      close();
      if (!same) { it.game.title = t; it.game.platform = p; it.game.setRef = ''; it.game.price = ''; it.waiting = true; }
      it.sure = true; if (same && complete(it)) it.checked = true;
      keep(); redraw(); work();
    };
  });
}
export { uuid, go };
