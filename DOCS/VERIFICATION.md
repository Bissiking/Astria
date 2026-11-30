# Vérifications Astria — 30 novembre 2026

| Vérification | Résultat |
| --- | --- |
| `npm run build` | Compilation de production réussie |
| `npm run typecheck` | Aucun diagnostic TypeScript |
| `npm run lint` | Aucun diagnostic ESLint |
| `npm test` | 16 tests réussis ; PostgreSQL éphémère, services simulés |
| `npm run test:e2e` | 2 parcours réussis ; API, sessions, révocation, affichage et coupure des sections Jeux/Musique |
| `npm audit` et audit sans dev | 0 vulnérabilité signalée |
| `npm run queue:once` | Lanceur exécuté, 0 promotion et 0 report sans favori éligible |
| `prisma migrate status --config prisma7.config.ts` | Trois migrations appliquées, schéma à jour |
| `npm run db:seed` | Permissions (dont `request.music`), rôles et intégrations resynchronisés |
| Détecteur Impeccable | `[]` |

Captures vérifiées dans `.impeccable/review/` : fiche film en 390/1284/1440px, saisons/compte/demandes/administration en 390/1440px. Les comptes portant « fixture temporaire » sont réservés aux tests et supprimés après exécution.

Les sections **Jeux** et **Musique** sont coupées en production : le proxy répond 404 sur `/games`, `/music` et `/music/[id]`, les pages restent accessibles avec `next dev`. La bascule unique est `DEV_ONLY_SECTIONS` (`src/lib/sections.ts`), qui pilote aussi la navigation et les liens des demandes du suivi. Le test navigateur vérifie les trois 404 et capture la page **Mes demandes** à la place de Musique ; `tests/sections.test.ts` couvre la correspondance de routes et la condition d’activation. La couverture de présence d’un album dépend de la bibliothèque musicale Jellyfin.

qBittorrent est supervisé en **lecture seule** : test de connexion (authentification par formulaire et cookie `SID`) et affichage de l’état global dans l’administration. `tests/qbittorrent.test.ts` joue le client contre un serveur local simulé — connexion, réutilisation de session, reconnexion après expiration, refus d’authentification et agrégation sans détail de torrent. Aucun accès réel n’a été nécessaire.

La revue indépendante de l’interface n’a établi aucun défaut visuel matériel sur ces captures. Son verdict initial `fix` concernait un film Radarr existant non surveillé. Après correction et ajout d’un test, verdict `ship` **sur cette correction ciblée** : surveillance réactivée, profil et chemin existants conservés.

Le warning d’hydratation qui a ouvert la session du 29 novembre ne se reproduit plus : `/`, `/requests`, `/music` et `/account` chargés dans Chrome (dev) sans avertissement ni erreur console.

La recette connectée reste à effectuer avec les accès réels RomM, Sonarr/Radarr/Lidarr, Gotify, qBittorrent et un compte Jellyfin lié. Les tests locaux n’ont envoyé aucune écriture à ces services réels. La synchronisation de lecture est un instantané manuel ; la promotion des favoris nécessite le worker ou un ordonnanceur. FileBrowser Quantum reste en préparation sans upload.
