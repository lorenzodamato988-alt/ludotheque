// Relais Cloudflare de Ma Ludothèque (version web / iPhone)
//
// Il garde les identifiants développeur ScreenScraper À L'ABRI : ils sont rangés dans les « secrets »
// du Worker (SS_DEV_ID, SS_DEV_PASSWORD), jamais dans l'appli ni dans ce fichier.
// Les adresses d'images de ScreenScraper contiennent ces mots de passe : le relais les retire avant
// de les envoyer à l'appli, et les remet seulement quand il va chercher l'image lui-même.
//
// Routes :
//   GET /search?q=…&system=…        recherche d'un jeu (jeuRecherche)
//   GET /media?p=…                  image (ou notice) d'un jeu, sans exposer les identifiants
//   GET /upc?code=…                 nom d'un produit par son code-barres (UPCitemdb)

const SOFT = 'MaLudotheque';
// Seule l'appli a le droit d'utiliser le relais (adresse GitHub Pages + tests sur le PC)
const ALLOWED = [
  'https://lorenzodamato988-alt.github.io',
  'http://localhost:8080',
  'http://127.0.0.1:8080',
];
const CRED_PARAMS = ['devid', 'devpassword', 'softname', 'ssid', 'sspassword'];

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': ALLOWED.includes(origin) ? origin : ALLOWED[0],
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'X-SS-User, X-SS-Password',
    'Vary': 'Origin',
  };
}

function json(data, status, origin, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors(origin), ...extra },
  });
}

/** Retire les identifiants d'une adresse ScreenScraper (ce qui reste peut voyager sans risque). */
function stripCreds(url) {
  try {
    const u = new URL(url);
    if (!u.hostname.endsWith('screenscraper.fr')) return null;
    CRED_PARAMS.forEach(p => u.searchParams.delete(p));
    return u.toString();
  } catch (e) {
    return null;
  }
}

function addCreds(url, env, user, pwd) {
  const u = new URL(url);
  u.searchParams.set('devid', env.SS_DEV_ID);
  u.searchParams.set('devpassword', env.SS_DEV_PASSWORD);
  u.searchParams.set('softname', SOFT);
  if (user) { u.searchParams.set('ssid', user); u.searchParams.set('sspassword', pwd || ''); }
  return u.toString();
}

const SS_ERRORS = {
  401: 'ScreenScraper est fermé aux non-inscrits en ce moment : ajoute ton compte ScreenScraper dans les réglages.',
  403: 'Identifiants ScreenScraper refusés : vérifie ton compte dans les réglages.',
  423: 'ScreenScraper est en maintenance, réessaie plus tard.',
  429: 'ScreenScraper est très demandé : réessaie dans une minute.',
  430: 'Quota ScreenScraper du jour atteint. Avec ton compte ScreenScraper (réglages), tu en as plus.',
  431: 'Quota ScreenScraper du jour atteint. Avec ton compte ScreenScraper (réglages), tu en as plus.',
};

/** Réponse ScreenScraper → résultats simplifiés, sans aucun mot de passe. */
function simplify(game) {
  const names = (game.noms || []).filter(n => n && n.text);
  if (!names.length) return null;
  const nameIn = r => (names.find(n => n.region === r) || {}).text;
  const name = ['fr', 'eu', 'wor', 'us', 'ss', 'jp'].map(nameIn).find(Boolean) || names[0].text;
  const years = (game.dates || []).map(d => parseInt(String(d.text || '').slice(0, 4), 10)).filter(y => y > 1970);
  const genres = (game.genres || []).sort((a, b) => (b.principale === '1') - (a.principale === '1')).slice(0, 2).map(g => {
    const ns = g.noms || [];
    return (ns.find(n => n.langue === 'fr') || ns.find(n => n.langue === 'en') || ns[0] || {}).text;
  }).filter(Boolean);
  const medias = (game.medias || []).map(m => ({ type: m.type, region: m.region || '', p: stripCreds(m.url || '') })).filter(m => m.p);
  return {
    name,
    names: names.map(n => n.text),
    system: parseInt((game.systeme || {}).id, 10) || null,
    year: years.length ? String(Math.min(...years)) : '',
    genre: [...new Set(genres)].join(', '),
    players: (game.joueurs && game.joueurs.text && game.joueurs.text !== 'null') ? game.joueurs.text : '',
    medias,
  };
}

async function search(url, env, origin, request) {
  const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
  const system = (url.searchParams.get('system') || '').replace(/\D/g, '');
  if (q.length < 2) return json({ hits: [] }, 200, origin);
  const user = request.headers.get('X-SS-User') || '';
  const pwd = request.headers.get('X-SS-Password') || '';
  // Mise en cache 7 jours (sans le compte de l'utilisateur dans la clé : les résultats sont les mêmes)
  const cacheKey = new Request(`https://cache.ludotheque/search?q=${encodeURIComponent(q.toLowerCase())}&s=${system}`);
  const cache = caches.default;
  const hit = await cache.match(cacheKey);
  if (hit) return json(await hit.json(), 200, origin);

  let api = 'https://api.screenscraper.fr/api2/jeuRecherche.php?output=json&recherche=' + encodeURIComponent(q);
  if (system) api += '&systemeid=' + system;
  const r = await fetch(addCreds(api, env, user, pwd), { headers: { 'User-Agent': 'MaLudotheque-relais/1.0' } });
  if (r.status === 404) return json({ hits: [] }, 200, origin);
  if (!r.ok) return json({ error: SS_ERRORS[r.status] || `ScreenScraper ne répond pas (erreur ${r.status}).` }, 502, origin);
  let data;
  try { data = await r.json(); } catch (e) { return json({ hits: [] }, 200, origin); }
  const jeux = (data.response && data.response.jeux) || [];
  const out = { hits: jeux.map(simplify).filter(Boolean) };
  await cache.put(cacheKey, new Response(JSON.stringify(out), { headers: { 'Cache-Control': 'max-age=604800' } }));
  return json(out, 200, origin);
}

async function media(url, env, origin, request) {
  const p = url.searchParams.get('p') || '';
  let target;
  try { target = new URL(p); } catch (e) { return json({ error: 'Adresse invalide.' }, 400, origin); }
  // Uniquement les médias de ScreenScraper (le relais ne sert pas à aller n'importe où)
  if (target.protocol !== 'https:' || !target.hostname.endsWith('screenscraper.fr') || !target.pathname.includes('media')) {
    return json({ error: 'Adresse refusée.' }, 400, origin);
  }
  const cacheKey = new Request('https://cache.ludotheque/media?' + encodeURIComponent(stripCreds(p) || p));
  const cache = caches.default;
  const cached = await cache.match(cacheKey);
  if (cached) {
    const h = new Headers(cached.headers);
    Object.entries(cors(origin)).forEach(([k, v]) => h.set(k, v));
    return new Response(cached.body, { status: 200, headers: h });
  }
  const user = request.headers.get('X-SS-User') || '';
  const pwd = request.headers.get('X-SS-Password') || '';
  const r = await fetch(addCreds(target.toString(), env, user, pwd));
  if (!r.ok) return json({ error: SS_ERRORS[r.status] || 'Image indisponible.' }, 502, origin);
  const type = r.headers.get('Content-Type') || 'application/octet-stream';
  const body = await r.arrayBuffer();
  await cache.put(cacheKey, new Response(body, { headers: { 'Content-Type': type, 'Cache-Control': 'max-age=2592000' } }));
  return new Response(body, { status: 200, headers: { 'Content-Type': type, ...cors(origin) } });
}

async function upc(url, origin) {
  const code = (url.searchParams.get('code') || '').replace(/\D/g, '');
  if (code.length < 8) return json({ title: '', image: '' }, 200, origin);
  const r = await fetch('https://api.upcitemdb.com/prod/trial/lookup?upc=' + code, { headers: { Accept: 'application/json' } });
  if (r.status === 429) return json({ error: 'Trop de scans pour aujourd\'hui sur la base de codes-barres, réessaie demain ou tape le nom.' }, 429, origin);
  if (!r.ok) return json({ title: '', image: '' }, 200, origin);
  const d = await r.json();
  const it = (d.items || [])[0] || {};
  return json({ title: it.title || '', image: (it.images || [])[0] || '' }, 200, origin);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (request.method !== 'GET') return json({ error: 'Méthode refusée.' }, 405, origin);
    // Les navigateurs envoient toujours l'origine : on refuse les autres sites
    if (origin && !ALLOWED.includes(origin)) return json({ error: 'Site non autorisé.' }, 403, origin);
    if (!env.SS_DEV_ID || !env.SS_DEV_PASSWORD) return json({ error: 'Relais pas encore configuré (secrets manquants).' }, 500, origin);
    const url = new URL(request.url);
    try {
      if (url.pathname === '/search') return await search(url, env, origin, request);
      if (url.pathname === '/media') return await media(url, env, origin, request);
      if (url.pathname === '/upc') return await upc(url, origin);
      return json({ ok: true, app: 'Ma Ludothèque' }, 200, origin);
    } catch (e) {
      return json({ error: 'Le relais a eu un souci, réessaie.' }, 500, origin);
    }
  },
};
