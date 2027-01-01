// Ludo, le singe malin : accueil, aide, fête après un ajout (mêmes règles que l'appli Android)
import { esc, norm, KIND_GAME, KIND_CONSOLE, KIND_ACCESSORY } from './util.js';
import { store } from './store.js';
import { Settings } from './db.js';
import { setForPlatform, linkSet } from './data.js';

export const partyOn = () => Settings.get('party', true);
export const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const LINES = ["Besoin d'un coup de main ? Touche-moi !", "Une question sur l'appli ? Touche-moi !", "Je connais l'appli par cœur, touche-moi !"];
const line = LINES[Math.floor(Math.random() * LINES.length)];

/** Ludo sous les tuiles de l'accueil : un toucher ouvre l'aide. */
export const ludoHelper = () => `<button class="ludo" id="ludo" aria-label="Ouvrir l'aide"><img src="img/ludo_coucou.webp" alt="Ludo">
  <span>${store.games.length ? line : 'Salut, moi c\'est Ludo ! Touche-moi, je te montre comment ça marche.'}</span></button>`;

export const ludoHelpHeader = () => `<div class="ludo-head"><img src="img/ludo_telephone.webp" alt="Ludo"><div><div class="big accent">Je suis Ludo !</div>
  <div>Le singe malin qui t'aide pour ta collection rétro, et pas que. Je t'explique tout ici.</div></div></div>`;

// ---------- Souhaits réalisés ----------
export const wishFor = g => store.games.find(w => w.wishlist && w.id !== g.id &&
  ((g.barcode && w.barcode === g.barcode) || (g.title && w.title.trim().toLowerCase() === g.title.trim().toLowerCase())));
export const countWish = () => Settings.set('wishes_done', Settings.get('wishes_done', 0) + 1);

// ---------- Fenêtre par-dessus l'appli, avec Ludo et des confettis ----------
export const overlayOpen = () => !!document.querySelector('.party');

export function ludoOverlay(html, buttons) {
  document.querySelectorAll('.party').forEach(x => x.remove());
  const ov = document.createElement('div');
  ov.className = 'party';
  ov.innerHTML = `<div class="party-in"><img class="jump" src="img/ludo_joie.webp" alt="Ludo saute de joie">
    <div class="party-card">${html}<div class="btn-row party-btns">${buttons.map(([label], i) => `<button class="btn ${i ? '' : 'ghost'}" data-b="${i}">${label}</button>`).join('')}</div></div></div>`;
  const close = () => { ov.remove(); window.removeEventListener('popstate', close); };
  ov.onclick = e => { if (!e.target.closest('.party-card')) close(); };
  ov.querySelectorAll('[data-b]').forEach(b => { b.onclick = () => { close(); const f = buttons[+b.dataset.b][1]; if (f) f(); }; });
  document.body.appendChild(ov);
  setTimeout(() => { if (ov.isConnected) window.addEventListener('popstate', close); }, 800); // le retour ferme la fenêtre
  if (!still()) confetti(ov);
  return ov;
}

function confetti(ov) {
  const css = getComputedStyle(document.documentElement);
  const colors = ['--a1', '--a2', '--a3'].map(v => css.getPropertyValue(v).trim()).concat('#8A2BE2', '#FFD84D');
  const c = document.createElement('canvas');
  c.className = 'confetti';
  ov.appendChild(c);
  const w = c.width = innerWidth, h = c.height = innerHeight, x = c.getContext('2d');
  const R = Math.random;
  const papers = Array.from({ length: 80 }, (_, i) => ({ x: R(), delay: R() * 0.8, speed: 0.55 + R() * 0.5, sway: R() * 6.28, spin: (R() - 0.5) * 9, size: 7 + R() * 7, color: colors[i % colors.length] }));
  const t0 = performance.now();
  const frame = now => {
    const time = (now - t0) / 1000;
    x.clearRect(0, 0, w, h);
    if (time > 3 || !c.isConnected) { c.remove(); return; }
    x.globalAlpha = Math.min(1, Math.max(0, (3 - time) / 0.6));
    papers.forEach(p => {
      const t = time - p.delay;
      if (t <= 0) return;
      x.save();
      x.translate((p.x + 0.03 * Math.sin(t * 3 + p.sway)) * w, (-0.05 + t * p.speed) * h);
      x.rotate(p.spin * t);
      x.fillStyle = p.color;
      x.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      x.restore();
    });
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** Après un ajout : combien d'articles, et où en est le full set si le jeu en fait partie. */
export async function party(g, { wishDone = false, title = '', count = '', again = null } = {}) {
  const mine = store.games.filter(x => !x.wishlist);
  let countText = count, bar = '', setDone = false;
  if (!countText) {
    const n = mine.filter(x => x.kind === g.kind).length;
    const what = g.kind === KIND_GAME ? (n < 2 ? 'jeu' : 'jeux') : g.kind === KIND_CONSOLE ? (n < 2 ? 'console' : 'consoles')
      : g.kind === KIND_ACCESSORY ? (n < 2 ? 'accessoire' : 'accessoires') : (n < 2 ? 'extra' : 'extras');
    countText = `Tu as maintenant ${n} ${what}`;
  }
  let pct = 0;
  if (!title && g.kind === KIND_GAME) {
    const set = await setForPlatform(g.platform);
    const links = set && linkSet(set, mine.filter(x => x.kind === KIND_GAME));
    if (links && [...links.values()].some(x => x.id === g.id)) {
      const total = set.games.length, left = total - links.size;
      setDone = left <= 0;
      pct = 100 * links.size / total;
      bar = `<div class="row small party-set"><b class="grow ellipsis">${esc(set.label)}</b><b class="accent">${links.size} / ${total}</b></div>
        <div class="progress"><div class="party-bar" style="width:${100 * (links.size - 1) / total}%;background:var(--tab)"></div></div>
        ${left > 0 ? `<div class="small muted">${left === 1 ? 'Plus qu\'un seul jeu !' : `Encore ${left} jeux pour le full set`}</div>` : ''}`;
    }
  }
  const ov = ludoOverlay(`<div class="party-top accent">${setDone ? '🏆 FULL SET COMPLET !' : wishDone ? '🎯 Souhait réalisé !' : 'Ajouté !'}</div>
    <div class="party-title">${esc(title || g.title)}</div><div class="muted">${countText}</div>${bar}`,
  again ? [['Fermer'], ['🔍 Scanner un autre', again]] : [['Fermer']]);
  const b = ov.querySelector('.party-bar');
  if (b) setTimeout(() => { b.style.width = Math.max(2, pct) + '%'; }, 350);
}

export const sameTitle = (a, b) => norm(a) === norm(b);
