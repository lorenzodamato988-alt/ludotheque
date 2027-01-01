// Ajouter : scan du code-barres, code de l'étiquette, recherche par nom, catalogues
import { esc, toast, codeKey, norm, KIND_GAME, KIND_CONSOLE, KIND_ACCESSORY, KIND_EXTRA, collator, formatEuro, regionChip, priceText } from './util.js';
import { store, learnedCodes, learnCode, rememberedProduct, rememberProduct, rememberedTitle, hidePrices } from './store.js';
import { registerView, setBar, go, sheet, onLeave, padLoader } from './ui.js';
import { searchCode, guessCode, identifyAccessory, catalog, setList, setForPlatform, matchSet, setRef, allPlatforms } from './data.js';
import { startScan } from './scan.js';
import { searchGame, mediaUrl, systemFor, relayReady, lookupBarcode, canTgdb, tgdbSearch, tgdbImage } from './ss.js';

/** Menu « ➕ Ajouter » (ctx : type, console et liste où on se trouve). */
export function addMenu(ctx = {}) {
  const items = [
    ['📷', 'Scanner le code-barres', () => go('scan', { ctx })],
    ...(ctx.wishlist ? [] : [['⚡', 'Scan en rafale (toute une pile)', () => go('burst')]]),
    ['🏷️', 'Code de l\'étiquette (DMG-…, SLES-…)', () => go('code', { ctx })],
    ['🔍', 'Chercher par le nom', () => go('name', { ctx })],
    ['🕹️', 'Console (catalogue)', () => go('catalog', { type: 'consoles', ctx })],
    ['🎧', 'Accessoire officiel', () => go('catalog', { type: 'acc', ctx })],
    ['🧩', 'Extra (non officiel)', () => go('catalog', { type: 'extras', ctx })],
    ['✏️', 'À la main', () => go('edit', { draft: { kind: ctx.kind || KIND_GAME, platform: ctx.platform || '', wishlist: !!ctx.wishlist } })],
  ];
  sheet(`<h2>${ctx.wishlist ? '♡ Ajouter un souhait' : '➕ Ajouter'}</h2>` +
    items.map(([e, t], i) => `<button class="menu-btn" data-i="${i}"><span class="e">${e}</span>${t}</button>`).join(''),
  (el, close) => el.querySelectorAll('[data-i]').forEach(b => { b.onclick = () => { close(); items[+b.dataset.i][2](); }; }));
}

// ---------- Scan ----------
registerView('scan', async ({ ctx = {} }, main) => {
  setBar('📷 Scanner');
  main.innerHTML = `<video class="scan" id="v" muted playsinline></video>
    <p class="muted small" style="text-align:center">Vise le code-barres, bien à plat et éclairé.</p>
    <div class="card"><label class="f">Ou tape le code-barres</label>
    <div class="row"><input class="t" id="typed" inputmode="numeric"><button class="btn" id="ok">OK</button></div></div>`;
  let stop = null;
  const done = code => { if (stop) stop(); handleScanned(code.trim(), ctx); };
  main.querySelector('#ok').onclick = () => { const v = main.querySelector('#typed').value.trim(); if (v) done(v); };
  try {
    stop = await startScan(main.querySelector('#v'), done);
    onLeave(() => stop && stop());
  } catch (e) {
    main.querySelector('#v').outerHTML = `<div class="card">📷 La caméra n'est pas disponible (${esc(e.message || e.name)}). Autorise l'appareil photo pour ce site, ou tape le code.</div>`;
  }
});

/** Ce qui ressemble à un code d'étiquette va dans la recherche de codes ; les chiffres, au code-barres. */
async function handleScanned(code, ctx) {
  if (!/^\d{8,14}$/.test(code)) { go('code', { ctx, q: code }, true); return; }
  const mine = store.games.filter(g => g.barcode === code && !g.wishlist);
  if (mine.length && !ctx.wishlist) {
    const g = mine[0];
    sheet(`<h2>Tu as déjà « ${esc(g.title)} »</h2><p class="muted">${esc(g.platform)} · ${mine.length} exemplaire(s)</p>
      <button class="menu-btn" id="see"><span class="e">👀</span>Voir la fiche</button>
      <button class="menu-btn" id="copy"><span class="e">🔁</span>Ajouter un autre exemplaire (à échanger)</button>`, (el, close) => {
      el.querySelector('#see').onclick = () => { close(); go('fiche', { id: g.id }, true); };
      el.querySelector('#copy').onclick = () => {
        close();
        const { id, addedAt, coverUrl, notes, paid, ...rest } = g;
        go('edit', { draft: { ...rest, forTrade: true } }, true);
      };
    });
    return;
  }
  let title = await rememberedTitle(code);
  if (!title) {
    const p = await rememberedProduct(code);
    if (p && p.title) title = p.title;
  }
  if (!title) {
    toast('Recherche du produit…');
    const r = await lookupBarcode(code);
    if (r.title) { await rememberProduct(code, r); title = r.title; }
  }
  const draft = { barcode: code, kind: ctx.kind || KIND_GAME, wishlist: !!ctx.wishlist, platform: ctx.platform || '' };
  if (title) {
    const d = await splitPlatform(title);
    draft.title = d.title;
    if (!draft.platform) draft.platform = d.platform;
  } else toast('Code-barres inconnu : tape le titre.');
  go('edit', { draft }, true);
}

/** « Mario Kart 8 - Nintendo Switch » → titre + console. */
export async function splitPlatform(raw) {
  const platforms = (await allPlatforms()).sort((a, b) => b.length - a.length);
  const low = raw.toLowerCase();
  const p = platforms.find(x => x.length > 2 && low.includes(x.toLowerCase()));
  let title = raw;
  if (p) title = raw.replace(new RegExp('[\\s(\\-–:,]*' + p.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + '[\\s)]*', 'i'), ' ');
  title = title.replace(/\b(PAL|FR|EUR|VF|NEUF|new|sealed)\b/gi, ' ').replace(/\s{2,}/g, ' ').replace(/[\s\-–:,]+$/, '').trim();
  return { title: title || raw, platform: p || '' };
}

// ---------- Code de l'étiquette ----------
registerView('code', async ({ ctx = {}, q = '' }, main) => {
  setBar('🏷️ Code de l\'étiquette');
  main.innerHTML = `<div class="card"><label class="f">Code écrit sur l'étiquette ou la tranche</label>
    <input class="t" id="q" value="${esc(q)}" placeholder="DMG-ZL-FRA, SLES-50330, NUS-NSME-EUR…" autocapitalize="characters" autocomplete="off">
    <p class="muted small">85 000 codes dans l'appli, sans internet.</p></div><div id="res"></div>`;
  const input = main.querySelector('#q'), res = main.querySelector('#res');
  let timer = null, seq = 0;
  let hits0 = [];
  input.oninput = () => { clearTimeout(timer); timer = setTimeout(run2, 250); };
  async function run2() {
    const typed = input.value.trim(), my = ++seq;
    if (codeKey(typed).length < 4) { res.innerHTML = ''; return; }
    res.innerHTML = padLoader('Recherche…');
    const k = codeKey(typed);
    const learned = (await learnedCodes()).filter(e => codeKey(e.code) === k || codeKey(e.code).startsWith(k));
    hits0 = learned.map(e => ({ ...e, learned: true })).concat(await searchCode(typed)).slice(0, 30);
    const acc = await identifyAccessory(typed);
    if (my !== seq) return;
    const parts = [];
    if (acc) parts.push(`<div class="card item" data-acc="1"><div class="cover">🎧</div><div class="grow"><div class="title">${esc(acc.name)}</div>
      <div class="muted small">Accessoire officiel · ${esc(acc.platform)} · ${esc(acc.ref)}</div></div></div>`);
    for (let i = 0; i < hits0.length; i++) {
      const h = hits0[i];
      const set = await setForPlatform(h.platform);
      const m = set && matchSet(set, h.title, true);
      const cote = m && m.price != null && !hidePrices() ? `<span class="price">${formatEuro(m.price)}</span>` : '';
      parts.push(`<div class="card"><div class="row"><div class="grow"><div class="title">${esc(h.title)}</div>
        <div class="muted small">${esc(h.platform)} · ${esc(regionChip(h.region) || h.region)} · ${esc(h.code)}${h.approx ? ' · <span class="accent2">code proche</span>' : ''}${h.learned ? ' · 🧠 appris' : ''}</div>
        ${m ? `<div class="small">📋 Full set n° ${m.n}</div>` : ''}</div>${cote}</div>
        <div class="btn-row" style="margin-top:8px"><button class="btn" data-hit="${i}">➕ Collection</button><button class="btn ghost" data-hit="${i}" data-wish="1">♡ Souhait</button></div></div>`);
    }
    if (!hits0.length && !acc) parts.push(await unknownPanel(typed));
    res.innerHTML = parts.join('');
    if (acc) res.querySelector('[data-acc]').onclick = () => go('edit', { draft: { kind: KIND_ACCESSORY, title: acc.name, platform: acc.platform, model: acc.ref, year: acc.year || '', wishlist: !!ctx.wishlist } });
    res.querySelectorAll('[data-hit]').forEach(b => {
      b.onclick = async () => go('edit', { draft: await draftFromHit(hits0[+b.dataset.hit], typed, b.dataset.wish === '1') });
    });
    bindUnknown(res, typed, ctx);
  }
  if (q) run2(); else input.focus();
});

async function draftFromHit(h, typed, wish) {
  const set = await setForPlatform(h.platform);
  const m = set && matchSet(set, h.title, true);
  return {
    kind: KIND_GAME, title: h.title, platform: h.platform, region: h.region || '', model: h.code || typed.toUpperCase(),
    wishlist: wish, setRef: m ? setRef(set, m) : '', price: m && m.price != null ? priceText(m.price) : '',
  };
}

async function unknownPanel(typed) {
  const g = await guessCode(typed);
  const sets = await setList();
  const guessed = g.platforms.slice(0, 4);
  const others = sets.map(s => s.platform).filter(p => !guessed.includes(p)).sort(collator.compare);
  return `<div class="card" id="unk" data-region="${esc(g.region)}"><div class="title">❓ Code inconnu</div>
    <p class="muted small">Il n'est pas encore dans l'appli. Choisis la console puis le jeu : l'appli retiendra ce code pour la prochaine fois.</p>
    ${guessed.length ? `<p class="small">Sûrement : </p>` : ''}
    <div class="chips" style="flex-wrap:wrap">${guessed.map(p => `<button class="chip on" data-pf="${esc(p)}">${esc(p)}</button>`).join('')}</div>
    <label class="f">Autre console</label><select class="t" id="otherPf"><option value="">—</option>${others.map(p => `<option>${esc(p)}</option>`).join('')}</select>
    <div class="btn-row" style="margin-top:10px"><button class="btn ghost" id="manual">✏️ Taper le titre moi-même</button></div></div>`;
}

function bindUnknown(res, typed, ctx) {
  const unk = res.querySelector('#unk');
  if (!unk) return;
  const region = unk.dataset.region || '';
  const pickSet = async platform => {
    const set = await setForPlatform(platform);
    if (!set) { go('edit', { draft: { kind: KIND_GAME, platform, model: typed.toUpperCase(), region, wishlist: !!ctx.wishlist } }); return; }
    setPicker(set, async (game) => {
      await learnCode({ code: typed.toUpperCase(), title: game.title, platform: set.platform, region });
      go('edit', { draft: { kind: KIND_GAME, title: game.title, platform: set.platform, model: typed.toUpperCase(), region, setRef: setRef(set, game), price: game.price != null ? priceText(game.price) : '', wishlist: !!ctx.wishlist } });
    });
  };
  unk.querySelectorAll('[data-pf]').forEach(b => { b.onclick = () => pickSet(b.dataset.pf); });
  unk.querySelector('#otherPf').onchange = e => { if (e.target.value) pickSet(e.target.value); };
  unk.querySelector('#manual').onclick = () => go('edit', { draft: { kind: KIND_GAME, model: typed.toUpperCase(), region, wishlist: !!ctx.wishlist } });
}

/** Liste du full set où l'on choisit un jeu. */
export function setPicker(set, onPick) {
  const all = set.games.concat(...Object.values(set.extras));
  sheet(`<h2>📋 ${esc(set.label)}</h2><input class="t" id="f" placeholder="Cherche le titre…" autocomplete="off"><div id="l" style="margin-top:8px"></div>`, (el, close) => {
    const list = el.querySelector('#l');
    const draw = () => {
      const k = norm(el.querySelector('#f').value);
      const found = (k ? all.filter(g => g.key.includes(k)) : all).slice(0, 80);
      list.innerHTML = found.map((g, i) => `<div class="setrow" data-i="${i}"><span class="n">${g.zone ? g.zone.toUpperCase() : g.n}</span><span class="grow">${esc(g.title)}</span></div>`).join('')
        || '<p class="muted">Rien trouvé.</p>';
      list.querySelectorAll('[data-i]').forEach(r => { r.onclick = () => { close(); onPick(found[+r.dataset.i]); }; });
    };
    el.querySelector('#f').oninput = draw;
    draw();
  });
}

// ---------- Recherche par le nom (ScreenScraper, puis TheGamesDB) ----------
registerView('name', async ({ ctx = {} }, main) => {
  setBar('🔍 Chercher par le nom');
  const platforms = (await allPlatforms()).filter(p => systemFor(p) || canTgdb(p)).sort(collator.compare);
  main.innerHTML = `<div class="card"><label class="f">Titre du jeu</label><input class="t" id="t" autocomplete="off">
    <label class="f">Console</label><select class="t" id="p"><option value="">Toutes</option>${platforms.map(p => `<option ${p === ctx.platform ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
    <div class="btn-row" style="margin-top:10px"><button class="btn block" id="go">🔍 Chercher</button></div>
    ${relayReady() ? '' : '<p class="accent2 small">La recherche en ligne n\'est pas encore installée (relais).</p>'}</div><div id="res"></div>`;
  const res = main.querySelector('#res');
  const run = async () => {
    const t = main.querySelector('#t').value.trim(), p = main.querySelector('#p').value;
    if (t.length < 2) { toast('Écris au moins 2 lettres.'); return; }
    res.innerHTML = padLoader('Recherche en ligne…');
    let hits;
    try { hits = await searchGame(t, p); } catch (e) { res.innerHTML = `<div class="card">${esc(e.message)}</div>`; return; }
    if (!hits.length) {
      // Consoles récentes : TheGamesDB
      try { hits = (await tgdbSearch(t, p)).map(h => ({ ...h, tgdb: true })); } catch (e) { /* rien */ }
    }
    if (!hits.length) { res.innerHTML = '<div class="card">Rien trouvé. Essaie un autre nom, ou ajoute-le à la main.</div>'; return; }
    const pfOf = h => (h.tgdb ? h.platform : pfName(h.system));
    const pfName = id => platforms.find(x => systemFor(x) === id) || p;
    res.innerHTML = hits.slice(0, 25).map((h, i) => {
      const th = h.tgdb ? tgdbImage(h) : mediaUrl(h, 'box-2D', '', true);
      return `<div class="card item" data-i="${i}"><div class="cover">${th ? `<img src="${esc(th)}" alt="" loading="lazy" onerror="this.remove()">` : '🎮'}</div>
        <div class="grow"><div class="title">${esc(h.name)}</div><div class="muted small">${esc(pfOf(h))}${h.year ? ' · ' + esc(h.year) : ''}${h.genre ? ' · ' + esc(h.genre) : ''}</div></div></div>`;
    }).join('');
    res.querySelectorAll('[data-i]').forEach(c => {
      c.onclick = () => {
        const h = hits[+c.dataset.i];
        go('edit', { draft: { kind: KIND_GAME, title: h.name, platform: pfOf(h), year: h.year, genre: h.genre, players: h.players, wishlist: !!ctx.wishlist } });
      };
    });
  };
  main.querySelector('#go').onclick = run;
  main.querySelector('#t').onkeydown = e => { if (e.key === 'Enter') run(); };
  main.querySelector('#t').focus();
});

// ---------- Catalogues ----------
registerView('catalog', async ({ type, ctx = {} }, main) => {
  const c = await catalog();
  const wish = !!ctx.wishlist;
  const titles = { consoles: '🕹️ Consoles', acc: '🎧 Accessoires officiels', extras: '🧩 Extra' };
  setBar(titles[type]);
  const list = type === 'consoles' ? c.consoles : type === 'acc' ? c.accessories : c.extras;
  const pfs = [...new Set(list.map(x => x.platform))].sort(collator.compare);
  let pf = ctx.platform && pfs.includes(ctx.platform) ? ctx.platform : '';
  main.innerHTML = `<input class="t" id="f" placeholder="Chercher…" autocomplete="off">
    <div class="chips" id="chips" style="margin:10px 0">${['', ...pfs].map(p => `<button class="chip ${p === pf ? 'on' : ''}" data-p="${esc(p)}">${p ? esc(p) : 'Toutes'}</button>`).join('')}</div><div id="l"></div>`;
  const draw = () => {
    const k = norm(main.querySelector('#f').value);
    const found = list.filter(x => (!pf || x.platform === pf) && (!k || norm(x.name + ' ' + (x.ref || '') + ' ' + (x.maker || '')).includes(k))).slice(0, 200);
    main.querySelector('#l').innerHTML = found.map((x, i) => `<div class="card item" data-i="${i}"><div class="cover">${type === 'consoles' ? '🕹️' : type === 'acc' ? '🎧' : '🧩'}</div>
      <div class="grow"><div class="title">${esc(x.name)}</div><div class="muted small">${esc(x.platform)}${x.ref ? ' · ' + esc(x.ref) : ''}${x.year ? ' · ' + esc(x.year) : ''}</div></div></div>`).join('')
      || '<p class="muted">Rien trouvé. Tu peux l\'ajouter à la main.</p>';
    main.querySelectorAll('#l [data-i]').forEach(r => {
      r.onclick = () => {
        const x = found[+r.dataset.i];
        const kind = type === 'consoles' ? KIND_CONSOLE : type === 'acc' ? KIND_ACCESSORY : KIND_EXTRA;
        go('edit', { draft: { kind, title: x.name, platform: x.platform, model: x.ref || '', year: x.year || '', wishlist: wish } });
      };
    });
  };
  main.querySelector('#f').oninput = draw;
  main.querySelectorAll('#chips [data-p]').forEach(b => {
    b.onclick = () => { pf = b.dataset.p; main.querySelectorAll('#chips .chip').forEach(x => x.classList.toggle('on', x === b)); draw(); };
  });
  draw();
});


