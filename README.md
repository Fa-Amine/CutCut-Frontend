# CutCut — site web

Angular 19, déployé par Vercel (`main` = production). L'API est dans `BarberGo-BackEnd`.

```bash
npm ci
npm start          # API locale : http://localhost:8080 (environment.development.ts)
npm run test:ci    # tests sans fenêtre
npm run build      # production, dans dist/
```

## Session

Un seul jeton opaque, reçu à la connexion et envoyé dans `Authorization: Bearer` par `auth.interceptor.ts`,
à l'API CutCut uniquement. Le type de professionnel (indépendant, directeur, employé) vient toujours du serveur.

## Mise en production

Cette version exige le backend à session unique (branche `polish`). Ordre : backend, puis site aussitôt après.
Une fois le site en ligne, activer `CUTCUT_WS_REQUIRE_SESSION=true` sur le backend.

Les domaines autorisés sont listés dans la CSP de `vercel.json` : tout nouveau service externe doit y être ajouté.
