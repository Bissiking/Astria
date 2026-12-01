# Astria

Portail privé de demandes de films, séries, albums et jeux. Next.js 16 App Router, TypeScript, PostgreSQL / Prisma 7, authentification Kyros SSO v4.

## Installation

```powershell
npm ci
Copy-Item .env.example .env
# Renseigner DATABASE_URL, APP_URL, AUTH_SECRET et les paramètres Kyros.
npm run db:deploy
npm run db:seed
npm run dev
```

Conserver les valeurs de connexion PostgreSQL existantes lors du renommage : le nom de la base n’a pas changé. `AUTH_SECRET` doit être aléatoire ; les secrets restent exclusivement dans l’environnement serveur. Le build télécharge les polices Google pour les servir ensuite localement.

```powershell
npm run build
npm run start
```

## Demandes et priorité

- Tout compte **actif** reçoit les permissions de demande de film, série, album et jeu. Un refus individuel de permission reste applicable. L’approbation automatique nécessite une permission distincte.
- Une demande de série porte sur **une saison**. La bascule « toutes les saisons » demande uniquement les saisons encore non demandées et impose une priorité basse, même pour un VIP.
- Ordre de traitement : VIP (200), standard (100), série complète (10), puis date de création croissante dans chaque groupe. L’administration permet un envoi explicite des demandes approuvées à Sonarr, Radarr ou Lidarr.
- Quota partagé entre films, séries, albums et jeux : 5 demandes non clôturées pour un compte standard, 10 pour un VIP par défaut. Le quota individuel prime sur celui du groupe ; la permission `request.unlimited` dispense du quota. Une demande refusée ou disponible libère une place.
- Les favoris ne consomment pas le quota. Leur demande automatique est désactivée par défaut et peut être activée depuis « Mon compte ».

## Musique

> **Coupée en production** : en attendant la bibliothèque Lidarr, la section suit la même recette que les Jeux (voir plus bas). Le code reste en place et se réactive en une ligne.

La page **Musique** interroge Deezer (catalogue canonique, sans clé API) complété par iTunes ; les pochettes manquantes replient sur Cover Art Archive. La présence d’un album est vérifiée dans la bibliothèque musicale de Jellyfin, avec repli « Non vérifié » si Jellyfin est absent.

Une demande porte sur **un album entier**, consomme une place du quota partagé et se protège par les permissions `request.music` et `request.autoApprove.music`. L’envoi explicite part vers **Lidarr** : profil qualité et dossier racine vérifiés avant enregistrement, recherche à l’envoi désactivée par défaut. Un album déjà suivi par Lidarr conserve ses réglages. Le téléchargement et l’import restent gérés par Lidarr, sans synchronisation automatique côté Astria.

## File automatique des favoris

Lancer **un processus supervisé** en complément du serveur web :

```powershell
npm run queue:work
```

Il examine la file toutes les minutes. Un traitement ponctuel est aussi disponible :

```powershell
npm run queue:once
```

Alternative pour un ordonnanceur externe : configurer `QUEUE_CRON_SECRET` (32 caractères aléatoires minimum), puis appeler périodiquement `POST /api/jobs/queue` avec `Authorization: Bearer <secret>`. Le secret ne doit pas figurer dans l’URL. Le bouton d’administration permet un traitement manuel sans ordonnanceur.

Une promotion par compte et par délai, avec contrôle du quota, du compte actif, des permissions et de la charge globale. Le délai par défaut est de **5 jours après la plus récente** des dates suivantes : ajout du favori, fin d’une demande, précédente promotion. Le premier départ attend donc aussi 5 jours. Les paramètres sont modifiables dans l’administration.

Chaque passage tente au plus 5 promotions ; un bail PostgreSQL de 10 minutes empêche deux instances de traiter la même file en parallèle. Une erreur d’intégration reporte le favori. Un doublon ou un contenu déjà disponible désactive sa demande automatique. L’implémentation examine les 1000 favoris automatiques les plus anciens avant de les trier par priorité ; au-delà, la priorité VIP globale n’est pas garantie.

## Intégrations

| Service | Configuration serveur | Fonction livrée |
| --- | --- | --- |
| TMDB | `TMDB_API_KEY` | Catalogue et métadonnées vérifiées côté serveur |
| Jellyfin | `JELLYFIN_URL`, `JELLYFIN_API_KEY` | Disponibilité et synchronisation manuelle des lectures |
| Radarr | `RADARR_URL`, `RADARR_API_KEY` | Test, profils et dossiers vérifiés, envoi d’un film approuvé |
| Sonarr | `SONARR_URL`, `SONARR_API_KEY` | Test, profils et dossiers vérifiés, envoi des seules saisons demandées |
| Lidarr | `LIDARR_URL`, `LIDARR_API_KEY` | Test, profils et dossiers vérifiés, envoi d’un album approuvé |
| RomM | `ROMM_URL`, `ROMM_API_KEY` | Plateformes, recherche de présence, demandes de jeux à traiter manuellement |
| IGDB (Twitch) | `IGDB_CLIENT_ID`, `IGDB_CLIENT_SECRET` | Catalogue de jeux, recherche multiplateforme, demandes de jeux à traiter manuellement |
| Gotify | `GOTIFY_URL`, `GOTIFY_TOKEN` | Canal commun de l’équipe, événements configurables, journal d’envoi |
| FileBrowser Quantum | `FILEBROWSER_URL`, `FILEBROWSER_API_KEY` | Préparation persistée : source et dossiers films/séries ; upload désactivé |
| qBittorrent | `QBITTORRENT_URL` et `QBITTORRENT_API_KEY` ou les identifiants `QBITTORRENT_USERNAME` et `QBITTORRENT_PASSWORD` | Test de connexion et état global en lecture seule (progression, vitesses, espace) |

Les adresses et secrets sont configurés dans l’environnement. L’interface admin affiche les adresses et l’état de présence des secrets, jamais leurs valeurs. Les clés ne sont pas enregistrées dans les paramètres JSON.

Les sections **Musique** et **Jeux** sont réservées au développement : leur entrée de navigation n’apparaît qu’avec `next dev`, et `/music`, `/music/[id]` et `/games` répondent 404 en production. Leur bascule est unique, dans `DEV_ONLY_SECTIONS` (`src/lib/sections.ts`) : retirer une section de ce tableau la réactive partout (proxy, navigation, liens de demandes). Les demandes et favoris déjà enregistrés restent visibles dans le suivi et le compte, sans lien vers les pages coupées.

Dans l’administration Sonarr/Radarr/Lidarr, choisir le profil qualité et le dossier racine. La recherche à l’envoi est **désactivée par défaut**. Si elle est activée, l’envoi explicite peut lancer les recherches et téléchargements gérés par le service. Les profils et chemins existants sont conservés lors de l’envoi d’un contenu déjà connu du service.

L’administration supervise qBittorrent **en lecture seule** et permet de tester la connexion. Configurez `QBITTORRENT_URL` et choisissez une méthode d’authentification côté serveur.

- **Clé API (qBittorrent 5.2+)**. Générez une clé dans les préférences WebUI de qBittorrent, section « Clé API », puis renseignez `QBITTORRENT_API_KEY`. Astria envoie la clé dans l’en-tête `Authorization: Bearer`. Quand la variable est renseignée, un refus de la clé apparaît dans le test de connexion et le mode par session reste désactivé. [Documentation officielle](https://github.com/qbittorrent/qBittorrent/wiki/API-Key-Authentication-%28%E2%89%A5v5.2.0%29)
- **Session WebUI**. Laissez `QBITTORRENT_API_KEY` vide et renseignez `QBITTORRENT_USERNAME` et `QBITTORRENT_PASSWORD`. Astria accepte les réponses de connexion HTTP 200 avec `Ok.` ou HTTP 204 avec un cookie de session valide (`SID` ou `QBT_SID_<port>`). Le cookie est conservé en mémoire côté serveur et la session est renouvelée à expiration. [Documentation WebAPI](https://github.com/qbittorrent/qBittorrent/wiki/WebUI-API-%28qBittorrent-5.0%29)

Voir le [guide de mise à jour en production](DOCS/DEPLOIEMENT-0.2.1.md).

Les étapes téléchargement/import/disponibilité ne sont pas synchronisées automatiquement dans cette version. L’administrateur peut clôturer une demande comme disponible. Les workflows déjà présents dans le schéma ne constituent pas un worker complet d’orchestration des releases. Les notifications Gotify partent lors d’une création ou d’une décision admin ; aucun jeton n’est nécessaire côté navigateur.

## Mon compte et lectures

Compteurs exacts de demandes (films, saisons, albums et jeux), approuvées, en attente, refusées, disponibles et en erreur. Liste de suivi des 100 dernières demandes de chaque catégorie.

L’association Jellyfin se résout côté serveur à partir de l’identité Kyros (nom d’affichage, puis identifiant) : aucun identifiant à saisir, et la liste des comptes Jellyfin ne quitte jamais le serveur. Si l’association automatique est introuvable ou ambiguë, le propriétaire saisit son nom de compte Jellyfin exact, vérifié au moment de la liaison. Une association ne peut appartenir qu’à un seul compte Astria. Sa modification efface l’ancien instantané de lecture. Le propriétaire peut ensuite synchroniser ses films vus, épisodes vus, séries commencées et séries marquées vues, avec date de dernière lecture et compteur quand Jellyfin les fournit ; chaque synchronisation n’interroge que son propre compte.

Il s’agit d’un **instantané de l’état Jellyfin**, pas d’un historique exhaustif de chaque séance ni d’une connexion Trakt. Pas de correspondance automatique par email ou pseudo. Une synchronisation incomplète ne remplace pas les données existantes.

## Vérifications

```powershell
npm test
npm run lint
npm run typecheck
npm run build
npm audit
```

Les tests métier utilisent un schéma PostgreSQL temporaire et des intégrations simulées. Le compte PostgreSQL de test doit pouvoir créer un schéma. Ils couvrent les permissions, révocation, saisons, priorité basse VIP, quota concurrent, quota partagé jeux/séries, jeux persistés, délai et traitement des favoris, Radarr existant non surveillé, protection des mutations JSON, la bascule des sections coupées et l’état agrégé qBittorrent (client simulé sur une adresse locale).

Tests navigateur : démarrer un serveur de test avec `APP_URL=http://localhost:3100` sur le port 3100, puis `npm run test:e2e`. Chrome doit être installé (ou adapter le canal Playwright). Les sessions et demandes de test sont temporaires et supprimées après exécution. Les captures sont dans `.impeccable/review/` ; tailles 390, 1284 et 1440 px. Ne pas exécuter ces tests sur une base de production.

Le correctif `effect@3.22.1` est imposé uniquement sous `@prisma/config` pour corriger [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw) sans rétrograder Prisma. Revoir cet override lorsque Prisma intègre une version corrigée.

Voir [DOCS/SECURITY.md](DOCS/SECURITY.md) pour les contrôles et leurs limites. Les contrats d’API de référence sont [RomM](https://docs.romm.app/latest/API-and-Development/API-Reference/), [Sonarr](https://sonarr.tv/docs/api/), [Radarr](https://radarr.video/docs/api/) et [Gotify](https://gotify.net/api-docs).
