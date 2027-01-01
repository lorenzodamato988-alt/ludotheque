// Petits outils d'affichage : navigation, barre du haut, fenêtres du bas
import { esc, kindIcon, priceValue, formatEuro, regionChip } from './util.js';
import { hidePrices } from './store.js';

const VIEWS = {};
export const registerView = (name, fn) => { VIEWS[name] = fn; };

const stack = [];
let scrolls = [];
export const current = () => stack[stack.length - 1];

export async function go(name, params = {}, replace = false) {
  scrolls[stack.length - 1] = window.scrollY;
  if (replace && stack.length) { stack[stack.length - 1] = { name, params }; history.replaceState({ d: stack.length }, ''); }
  else { stack.push({ name, params }); history.pushState({ d: stack.length }, ''); }
  await render(0);
}
export const back = () => { if (stack.length > 1) history.back(); };
/** Revient avant les pages d'ajout (scan, code, recherche, catalogue) : là où on était. */
const FLOW = ['edit', 'burst', 'scan', 'code', 'name', 'catalog'];
export function backOutOfAdd() {
  let n = 0;
  for (let i = stack.length - 1; i > 0 && FLOW.includes(stack[i].name); i--) n++;
  if (n) history.go(-n);
}
export async function refresh() { await render(window.scrollY); }

window.addEventListener('popstate', async e => {
  closeSheet();
  const d = (e.state && e.state.d) || 1;
  if (stack.length > 1 && d < stack.length) { stack.length = Math.max(1, d); await render(scrolls[stack.length - 1] || 0); }
  else if (stack.length <= 1) history.pushState({ d: 1 }, '');
});

export function startAt(name, params = {}) {
  stack.length = 0; stack.push({ name, params });
  history.replaceState({ d: 1 }, '');
  render(0);
}

async function render(scroll) {
  const v = current();
  const main = document.getElementById('main');
  const fab = document.getElementById('fab');
  fab.hidden = true;
  stopHooks.splice(0).forEach(f => { try { f(); } catch (e) { /* rien */ } });
  await VIEWS[v.name](v.params, main);
  window.scrollTo(0, scroll || 0);
}

// Choses à arrêter quand on quitte une page (caméra…)
const stopHooks = [];
export const onLeave = f => stopHooks.push(f);

export function setBar(title, right = []) {
  const bar = document.getElementById('bar');
  const showBack = stack.length > 1;
  bar.innerHTML = `${showBack ? '<button class="icon" id="bk" aria-label="Retour">←</button>' : ''}
    <h1>${title}</h1>${right.map((r, i) => `<button class="icon" data-r="${i}" aria-label="${esc(r.label || '')}">${r.icon}</button>`).join('')}`;
  if (showBack) bar.querySelector('#bk').onclick = back;
  bar.querySelectorAll('[data-r]').forEach(b => { b.onclick = () => right[+b.dataset.r].on(); });
}

export function showFab(on) {
  const fab = document.getElementById('fab');
  fab.hidden = false;
  fab.onclick = on;
}

// ---------- Fenêtre du bas ----------
let sheetEl = null;
export function sheet(html, bind) {
  closeSheet();
  sheetEl = document.createElement('div');
  sheetEl.className = 'sheet-bg';
  sheetEl.innerHTML = `<div class="sheet">${html}</div>`;
  sheetEl.onclick = e => { if (e.target === sheetEl) closeSheet(); };
  document.body.appendChild(sheetEl);
  if (bind) bind(sheetEl.firstChild, closeSheet);
  return closeSheet;
}
export function closeSheet() { if (sheetEl) { sheetEl.remove(); sheetEl = null; } }

export function ask(message, yesLabel = 'Oui', danger = false) {
  return new Promise(res => {
    sheet(`<h2>${message}</h2><div class="btn-row"><button class="btn ${danger ? 'danger' : ''}" id="y">${yesLabel}</button>
      <button class="btn ghost" id="n">Annuler</button></div>`, (el, close) => {
      el.querySelector('#y').onclick = () => { close(); res(true); };
      el.querySelector('#n').onclick = () => { close(); res(false); };
    });
  });
}

// ---------- Morceaux réutilisés ----------
export const coverBox = g => `<div class="cover" data-cover="${esc(g.id)}">${kindIcon(g.kind)}</div>`;

export function priceHtml(g) {
  if (hidePrices()) return '';
  const v = priceValue(g.price);
  return v == null ? '' : `<span class="price">${g.wishlist ? 'max ' : ''}${formatEuro(v)}</span>`;
}

export function itemRow(g) {
  const bits = [g.edition, g.condition, regionChip(g.region)].filter(Boolean).map(esc).join(' · ');
  return `<div class="card item" data-open="${esc(g.id)}">${coverBox(g)}
    <div class="grow"><div class="title ellipsis">${esc(g.title)}${g.steelbook ? '<span class="inline-badge">STEEL</span>' : ''}</div>
    <div class="muted small ellipsis">${esc(g.platform || 'Sans console')}${g.year ? ' · ' + esc(g.year) : ''}</div>
    <div class="small ellipsis">${bits}${g.forTrade ? ' <span class="accent2">🔁 À échanger</span>' : ''}</div></div>
    ${priceHtml(g)}</div>`;
}

export function itemTile(g) {
  return `<div class="tile-game" data-open="${esc(g.id)}">${coverBox(g)}${g.steelbook ? '<span class="badge">STEEL</span>' : ''}
    <div class="name">${esc(g.title)}</div></div>`;
}

export const padLoader = (text = 'Chargement…') => `<svg class="pad" viewBox="0 0 64 40"><rect class="body" x="3" y="3" width="58" height="34" rx="14"/>
  <rect class="cross" x="13" y="17" width="14" height="6" rx="1"/><rect class="cross" x="17" y="13" width="6" height="14" rx="1"/>
  <circle class="b1" cx="45" cy="16" r="4"/><circle class="b2" cx="51" cy="24" r="4"/></svg><p class="muted" style="text-align:center">${text}</p>`;
