// MR VISUALS — Worker du site (Cloudflare).
//
// Les fichiers du dossier dist/ sont servis directement par Cloudflare, sans passer par ce code
// (gratuit et illimité). Ce Worker n'est appelé que pour les adresses qui ne correspondent à aucun
// fichier, c'est-à-dire :
//   - la page d'accueil « / »  → on sert index.html ;
//   - une adresse sans « .html » ou avec une barre finale (/gallery, /gallery/) → redirection 301 vers la vraie page ;
//   - tout le reste → page 404 personnalisée (avec le vrai code 404).
//
// Les adresses des pages restent celles d'avant (/gallery.html, /golf.html…) : le référencement Google ne change pas.
export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const asset = (path) => env.ASSETS.fetch(new Request(new URL(path, url), request));

        if (url.pathname === '/') return asset('/index.html');

        // /gallery ou /gallery/ → /gallery.html (si la page existe)
        const bare = url.pathname.replace(/\/+$/, '');
        if (bare && !/\.[A-Za-z0-9]+$/.test(bare)) {
            const page = await asset(bare + '.html');
            if (page.ok) {
                url.pathname = bare + '.html';
                return Response.redirect(url.toString(), 301);
            }
        }

        const notFound = await asset('/404.html');
        return new Response(request.method === 'HEAD' ? null : notFound.body, { status: 404, headers: notFound.headers });
    },
};
