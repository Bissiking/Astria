Objective
- Construire l'application JellyWish (portail de demandes de films/séries pour l'écosystème LUMA) de zéro dans D:\DEV\NODEJS\JellyWish, en suivant les specs de DOCS\PROMPT.md et DOCS\Techno.md.
- Premier jalon : structure, PostgreSQL (Docker), auth OIDC Kyros, permissions, layout/identité, puis TMDB et le reste du workflow.
Important Details
- Stack imposée (DOCS\Techno.md) : Next.js 16 + TypeScript, Tailwind + shadcn/ui, PostgreSQL, Prisma, Auth.js/NextAuth (provider Kyros custom), Zod, BullMQ + Redis, Route Handlers Next.js, clients TS dédiés (TMDB/Radarr/Sonarr/Jellyfin/Gotify/qBittorrent), tests Vitest + Playwright.
- Versions installées : next@16.3.8, react@19.2.8, prisma@7.10.0 + @prisma/client@7.10.0 (stable, éviter le tag latest 8.0.0-rc), next-auth@5.0.0-beta.32, zod, @prisma/adapter-pg, pg, dotenv, @types/pg.
- Auth : Kyros OIDC v1 uniquement (pas de compte local) — doc : https://kyros.mhemery.fr/docs/oidc-v1.md, issuer https://kyros.mhemery.fr, discovery /.well-known/openid-configuration, scopes openid profile email roles, client_secret_basic, PKCE S256, callback {APP_URL}/api/auth/callback/kyros.
- Env vars nommées selon PROMPT : KYROS_ISSUER, KYROS_CLIENT_ID, KYROS_CLIENT_SECRET, AUTH_SECRET, DATABASE_URL, TMDB_API_KEY, etc. .env gitignoré, .env.example commitable (ajout !.env.example dans .gitignore).
- Pas de oidc provider dans Auth.js v5 beta.32 → provider custom type: "oidc" typé OIDCConfig depuis @auth/core/providers/oauth (subpath ./providers/* existe), idToken: false pour passer par /userinfo.
- next-auth/middleware est un stub déprécié qui throw → utiliser NextAuth(authConfig).auth comme proxy.
- Next.js 16 : middleware → proxy (un seul export fonction proxy + export const config matcher), docs dans node_modules/next/dist/docs/, règle AGENTS.md : lire ces docs avant d'écrire du code.
- Prisma 7 : config prisma7.config.ts (chargé via dotenv/config), generator prisma-client → output TypeScript src/generated/prisma (gitignoré, npx prisma generate nécessaire), driver adapter obligatoire (PrismaPg), migrations dans prisma/migrations.
- Décisions d'archi : src/modules/<module>/ (auth, permissions, audit, tmdb, requests, rules, releases, radarr, sonarr, jellyfin, gotify, notifications, admin), session JWT (pas d'adapter Auth.js, User provisionné au sign-in), permissions résolues serveur via DB (RolePermission ∪/- UserPermission), RoleMapping = miroir des rôles Kyros resync à chaque login.
- 9 vulnérabilités npm (transitives dev deps : braces, fast-glob, mysql2, @prisma/config…) — non bloquantes, npm audit fix --force refusé pour l'instant.
- Docker dispo : containers jellywish-postgres (postgres:17-alpine, port 5432, user/mdp/db jellywish) et jellywish-redis (redis:7-alpine, port 6379) UP via docker-compose.yml.
- Projet scaffoldé via dossier temp C:\Users\mathe\AppData\Local\Temp\opencode\jellywish car create-next-app refuse un nom avec majuscules ; repo git existant conservé (commit 5c057c9 Initial commit).
Work State
Completed
- Ossature : docker-compose (PostgreSQL 17 + Redis 7), schéma Prisma 7 complet, 3 migrations appliquées (init, astria_requests_account, music_album), client Prisma généré.
- Auth Kyros (provider custom OIDC/SSO v4), proxy Next 16, permissions résolues côté serveur, seed des permissions et des intégrations.
- Interface « Nuit violette » : layout et navigation unique, accueil TMDB, recherche, fiches film/série, demandes par saison, suivi, compte, administration, sign-in, i18n FR.
- Modules livrés : TMDB, Jellyfin (disponibilité + instantané de lecture), RomM/IGDB (jeux), musique (Deezer/iTunes/MusicBrainz + pages /music), demandes + quota partagé + file de favoris, dispatch Radarr/Sonarr/Lidarr, Gotify, jobs, audit, configuration des intégrations, FileBrowser en préparation seule.
- Sections Jeux et Musique coupées en production : interrupteur unique `DEV_ONLY_SECTIONS` (`src/lib/sections.ts`) qui pilote le proxy (404), la navigation, les liens des demandes du suivi et les gardes `notFound()` des pages ; test unitaire dédié. Commit `be1788b`.
- qBittorrent supervisé en lecture seule (PROMPT §12) : client `src/modules/qbittorrent/client.ts` (connexion formulaire + cookie `SID`, reconnexion après expiration), test de connexion dans `checkIntegration`, panneau d’administration `#qbittorrent` avec état global, progression et vitesses agrégés, test unitaire contre un serveur local simulé.
- Vérifications du 30/11/2026 : lint, typecheck, build, 16 tests unitaires, 2 tests e2e, npm audit 0, queue:once, migrate status, db:seed — détails dans DOCS/VERIFICATION.md.
- Documentation : README, PRODUCT.md, DESIGN.md, DOCS/SECURITY.md, DOCS/VERIFICATION.md ; musique et Lidarr ajoutés le 30/11 (variables LIDARR_URL/LIDARR_API_KEY comprises dans .env.example).

Active
- Coupe Musique committée par l’utilisateur (`be1788b « up »`) ; **reste non committé** : qBittorrent minimal (client, panneau admin, test unitaire), `tests/sections.test.ts` déjà committé mais script `npm test` à jour, docs (README, DOCS/SECURITY.md, DOCS/VERIFICATION.md, DOCS/REPRISE.md) et captures régénérées. `public/logo.png` est un fichier non suivi d’origine utilisateur.

Blocked
- Pas d’accès réel aux identifiants Kyros (KYROS_CLIENT_ID/SECRET vides) → flux SSO non testable de bout en bout.
- Recette connectée à faire avec RomM, Sonarr/Radarr/Lidarr, Gotify, un compte Jellyfin lié et FileBrowser.
- `npm test` exige Docker UP (jellywish-postgres) ; `npm run test:e2e` exige en plus `npm run build` puis un serveur `APP_URL=http://localhost:3100 npx next start -p 3100`.

Next Move
1. Committer le reste non committé (qBittorrent, docs, captures) si l’utilisateur le souhaite.
2. Recette connectée avec les accès réels (RomM, Sonarr/Radarr/Lidarr, Gotify, qBittorrent, Jellyfin), puis affiner au besoin les messages d’erreur d’intégration.
Relevant Files
- D:\DEV\NODEJS\JellyWish\DOCS\PROMPT.md : spec complète (flux, permissions §3, modèle §19, dossier modules §20, API §22, conventions §25).
- D:\DEV\NODEJS\JellyWish\DOCS\Techno.md : stack imposée.
- D:\DEV\NODEJS\JellyWish\prisma\schema.prisma : schéma DB source de vérité.
- D:\DEV\NODEJS\JellyWish\prisma7.config.ts : config Prisma 7 (schema, migrations, datasource).
- D:\DEV\NODEJS\JellyWish\docker-compose.yml : postgres:17-alpine + redis:7-alpine.
- D:\DEV\NODEJS\JellyWish\.env / .env.example : variables (secrets jamais commités).
- D:\DEV\NODEJS\JellyWish\src\modules\auth\ : config.ts, index.ts, kyros.ts, kyros-profile.ts, provision.ts, session.ts.
- D:\DEV\NODEJS\JellyWish\src\modules\permissions\ : catalog.ts, index.ts.
- D:\DEV\NODEJS\JellyWish\src\lib\ : env.ts, db.ts, api.ts.
- D:\DEV\NODEJS\JellyWish\src\types\next-auth.d.ts : augmentation des types de session.
- D:\DEV\NODEJS\JellyWish\src\proxy.ts : protection des routes (export proxy + config matcher, Next 16).
- D:\DEV\NODEJS\JellyWish\node_modules\next\dist\docs\ : docs Next 16 obligatoires avant code.
- D:\DEV\NODEJS\JellyWish\AGENTS.md : avertissement breaking changes Next 16, régénéré par next dev.
