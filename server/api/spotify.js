// Nébula, « En écoute » : Spotify n'accepte plus d'adresse de retour comme nebula://. Après la connexion,
// il revient ici (HTTPS) ; la page renvoie aussitôt vers l'app avec le code. Rien n'est gardé ni journalisé :
// le code ne sert qu'avec le secret PKCE resté dans le téléphone.
const SAFE = /^[A-Za-z0-9._~-]{1,1024}$/;

module.exports = (req, res) => {
  const query = req.query || {};
  const params = new URLSearchParams();
  for (const name of ['code', 'state', 'error']) {
    const value = typeof query[name] === 'string' ? query[name] : '';
    if (SAFE.test(value)) params.set(name, value);
  }
  const target = `nebula://spotify?${params.toString()}`;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
  res.status(200).send(`<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="0;url=${target}"><title>Nébula</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#14121c;color:#eee;font:16px system-ui,sans-serif;text-align:center}a{color:#c9b8ff}</style></head>
<body><p>Retour vers Nébula…<br><br><a href="${target}">Ouvrir Nébula</a></p></body></html>`);
};
