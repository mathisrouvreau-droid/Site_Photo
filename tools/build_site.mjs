// MR VISUALS — assemble le dossier « dist/ » qui est publié sur Cloudflare.
//
// Seul ce qui sert vraiment au site est copié (pages, styles, scripts, polices, vidéos, photos web,
// images de marque et de partage). Les originaux en pleine résolution (images/golf, images/portrait…),
// les outils (tools/), le compteur de visites (analytics/) et les fichiers du dépôt ne sont PAS publiés.
//
// Le script vérifie aussi que tout ce que les pages référencent existe bien dans dist/ :
// s'il manque un fichier, il s'arrête avec une erreur et rien n'est déployé (l'ancienne version reste en ligne).
//
// Usage :  node tools/build_site.mjs
import { cpSync, mkdirSync, rmSync, readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve, extname, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const SITE = 'https://mrvisuals.fr';

// --- ce qui est publié -------------------------------------------------------------------------
const DIRS = ['css', 'js', 'fonts', 'videos', 'images/web', 'images/brand', 'images/og'];
const FILES = ['sitemap.xml', 'robots.txt', 'images/og.jpg'];
const EXTRA = [['site-worker/_headers', '_headers']];           // [source, destination dans dist]
const ROOT_HTML = readdirSync(root).filter((f) => f.endsWith('.html'));
const JUNK = /(^|[\\/])(\.DS_Store|Thumbs\.db|desktop\.ini)$/i;

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const copy = (src, dst) => {
    const from = join(root, src);
    if (!existsSync(from)) throw new Error('Fichier ou dossier manquant : ' + src);
    mkdirSync(dirname(join(dist, dst)), { recursive: true });
    cpSync(from, join(dist, dst), { recursive: true, filter: (p) => !JUNK.test(p) });
};
ROOT_HTML.forEach((f) => copy(f, f));
FILES.forEach((f) => copy(f, f));
DIRS.forEach((d) => copy(d, d));
EXTRA.forEach(([s, d]) => copy(s, d));

// --- inventaire --------------------------------------------------------------------------------
const all = [];
(function walk(dir) {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p); else all.push(p);
    }
})(dist);
const rel = (p) => p.slice(dist.length + 1).split('\\').join('/');
const inDist = new Set(all.map(rel));
const LIMIT = 25 * 1024 * 1024;                                  // limite Cloudflare : 25 Mio par fichier
const problems = [];
let total = 0;
for (const p of all) {
    const s = statSync(p).size;
    total += s;
    if (s > LIMIT) problems.push('Fichier trop lourd pour Cloudflare (> 25 Mio) : ' + rel(p));
}
if (all.length > 20000) problems.push('Trop de fichiers (' + all.length + ' > 20 000)');

// --- vérification des références ---------------------------------------------------------------
const isExternal = (u) => /^(https?:|mailto:|tel:|data:|javascript:|#|\/\/)/i.test(u);
const clean = (u) => u.replace(/[?#].*$/, '');
function check(fromFile, ref) {
    let r = ref.trim();
    if (!r) return;
    if (r.startsWith(SITE + '/')) r = r.slice(SITE.length + 1);                // adresse absolue du site
    else if (isExternal(r)) return;
    r = clean(r);
    if (!r || r.endsWith('/')) return;
    const base = r.startsWith('/') ? '' : posix.dirname(fromFile);
    const target = posix.normalize(posix.join(base === '.' ? '' : base, r.replace(/^\//, '')));
    if (!extname(target)) return;                                              // adresse de page sans extension
    if (!inDist.has(target)) problems.push(fromFile + ' → fichier introuvable : ' + target);
}
for (const f of [...inDist].filter((n) => n.endsWith('.html'))) {
    const html = readFileSync(join(dist, f), 'utf8');
    for (const m of html.matchAll(/\b(?:src|href|poster|data-src|data-poster)=["']([^"']+)["']/g)) check(f, m[1]);
    for (const m of html.matchAll(/\bsrcset=["']([^"']+)["']/g)) m[1].split(',').forEach((c) => check(f, c.trim().split(/\s+/)[0]));
    for (const m of html.matchAll(/https:\/\/mrvisuals\.fr\/[^"'\s<>)\\]+/g)) check(f, m[0]);   // JSON-LD, partage…
}
for (const f of [...inDist].filter((n) => n.endsWith('.css'))) {
    const css = readFileSync(join(dist, f), 'utf8');
    for (const m of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) check(f, m[1]);
}
if (inDist.has('sitemap.xml')) {
    const xml = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) check('sitemap.xml', m[1]);
}
for (const must of ['index.html', '404.html', '_headers']) if (!inDist.has(must)) problems.push('Fichier indispensable absent : ' + must);

if (problems.length) {
    console.error('\nERREUR — dist/ incomplet, rien ne doit être déployé :');
    [...new Set(problems)].forEach((p) => console.error('  - ' + p));
    process.exit(1);
}
console.log('dist/ prêt : ' + all.length + ' fichiers, ' + (total / 1048576).toFixed(1) + ' Mio.');
