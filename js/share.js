// Partage d'une liste ou d'un article (même texte que l'appli Android)
import { esc, kindIcon, priceValue, formatEuro, collator, toast } from './util.js';
import { sheet } from './ui.js';

const NO_PLATFORM = 'Sans console';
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

export function shareDialog(title, items, priceLabel) {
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
