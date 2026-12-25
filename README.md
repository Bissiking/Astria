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
- Une demande de série porte sur **une saison** ou sur les saisons restantes. Astria exclut les saisons disponibles et celles couvertes par une demande active, quel que soit le compte demandeur. Les demandes de série complète ont une priorité basse, y compris pour un VIP.
- Ordre de traitement : VIP (200), standard (100), série complète (10), puis date de création croissante dans chaque groupe. L’administration permet un envoi explicite des demandes approuvées à Sonarr, Radarr ou Lidarr.
- Quota partagé entre films, séries, albums et jeux : 5 demandes non clôturées pour un compte standard, 10 pour un VIP par défaut. Le quota individuel prime sur celui du groupe ; la permission `request.unlimited` dispense du quota. Une demande refusée ou disponible libère une place.
- Les favoris ne consomment pas le quota. Leur demande automatique est désactivée par défaut et peut être activée depuis « Mon compte ».

## Musique

> **Coupée en production** : en attendant la bibliothèque Lidarr, la section suit la même recette que les Jeux (voir plus bas). Le code reste en place et se réactive en une ligne.

La page **Musique** interroge Deezer (catalogue canonique, sans clé API) complété par iTunes ; les pochettes manquantes replient sur Cover Art Archive. La présence d’un album est vérifiée dans la bibliothèque musicale de Jellyfin, avec repli « Non vérifié » si Jellyfin est absent.

Une demande porte sur **un album entier**, consomme une place du quota partagé et se protège par les permissions `request.music` et `request.autoApprove.music`. L’envoi explicite part vers **Lidarr** : profil qualité et dossier racine vérifiés avant enregistrement, recherche à l’envoi désactivée par défaut. Un album déjà suivi par Lidarr conserve ses réglages. Le téléchargement et l’import restent gérés par Lidarr, sans synchronisation automatique côté Astria.

## File automatique et jobs Aion

Lancer **un processus supervisé** en complément du serveur web :

```powershell
npm run queue:work
```

Il examine la file de favoris toutes les minutes. Un traitement ponctuel est aussi disponible :

```powershell
npm run queue:once
```

La file des favoris peut aussi être appelée par `POST /api/jobs/queue` avec `Authorization: Bearer <QUEUE_CRON_SECRET>` ou traitée immédiatement dans l’administration.

Aion planifie et déclenche les jobs Jellyfin, Radarr et nettoyage via le nœud Astria. Suivre la [configuration du nœud et les critères de nettoyage](DOCS/AION.md).

Une promotion par compte et par délai, avec contrôle du quota, du compte actif, des permissions et de la charge globale. Le délai par défaut est de **5 jours après la plus récente** des dates suivantes : ajout du favori, fin d’une demande, précédente promotion. Le premier départ attend donc aussi 5 jours. Les paramètres sont modifiables dans l’administration.

Chaque passage tente au plus 5 promotions. Un bail PostgreSQL de 10 minutes empêche deux instances de traiter la même file en parallèle. Une erreur d’intégration reporte le favori. Un doublon ou un contenu déjà disponible désactive sa demande automatique. La file applique la priorité et l’ancienneté avant de sélectionner jusqu’à 1 000 favoris.

## Intégrations

| Service | Configuration serveur | Fonction livrée |
| --- | --- | --- |
| TMDB | `TMDB_API_KEY` | Catalogue et métadonnées vérifiées côté serveur |
| Jellyfin | `JELLYFIN_URL`, `JELLYFIN_API_KEY` | Index de disponibilité et lectures via Aion, actualisation manuelle du profil |
| Radarr | `RADARR_URL`, `RADARR_API_KEY` | Envoi d’un film approuvé, suivi des téléchargements et des imports |
| Sonarr | `SONARR_URL`, `SONARR_API_KEY` | Test, profils et dossiers vérifiés, envoi des seules saisons demandées |
| Lidarr | `LIDARR_URL`, `LIDARR_API_KEY` | Test, profils et dossiers vérifiés, envoi d’un album approuvé |
| RomM | `ROMM_URL`, `ROMM_API_KEY` | Plateformes, recherche de présence, demandes de jeux à traiter manuellement |
| IGDB (Twitch) | `IGDB_CLIENT_ID`, `IGDB_CLIENT_SECRET` | Catalogue de jeux, recherche multiplateforme, demandes de jeux à traiter manuellement |
| Gotify | `GOTIFY_URL`, `GOTIFY_TOKEN` | Canal commun de l’équipe, événements configurables, journal d’envoi |
| FileBrowser Quantum | `FILEBROWSER_URL`, `FILEBROWSER_API_KEY` | Préparation persistée : source et dossiers films/séries ; upload désactivé |

Les adresses et secrets sont configurés dans l’environnement. L’interface admin affiche les adresses et l’état de présence des secrets, jamais leurs valeurs. Les clés ne sont pas enregistrées dans les paramètres JSON.

Les sections **Musique** et **Jeux** sont réservées au développement : leur entrée de navigation n’apparaît qu’avec `next dev`, et `/music`, `/music/[id]` et `/games` répondent 404 en production. Leur bascule est unique, dans `DEV_ONLY_SECTIONS` (`src/lib/sections.ts`) : retirer une section de ce tableau la réactive partout (proxy, navigation, liens de demandes). Les demandes et favoris déjà enregistrés restent visibles dans le suivi et le compte, sans lien vers les pages coupées.

Dans l’administration Sonarr/Radarr/Lidarr, choisir le profil qualité et le dossier racine. La recherche à l’envoi est **désactivée par défaut**. Si elle est activée, l’envoi explicite peut lancer les recherches et téléchargements gérés par le service. Les profils et chemins existants sont conservés lors de l’envoi d’un contenu déjà connu du service.

Astria confirme la disponibilité et clôture le périmètre observé quand Aion déclenche l’index Jellyfin. L’administration peut forcer la disponibilité sur la fiche et retirer ce forçage. Sonarr, Radarr et Lidarr gèrent la recherche, le téléchargement et l’import. Les notifications Gotify de création et de décision utilisent le canal configuré côté serveur.

## Astria Wrapped

La [collecte des séances Playback Reporting 19](DOCS/WRAPPED.md) est indépendante de la synchronisation du profil. Elle requiert la migration 0.4.4 et la programmation du job `jellyfin-playback-sync` dans Aion. Vérifier la connexion avec `npm run playback:check`. Le moteur annuel reste interne au serveur.

## Mon compte et lectures

Le profil regroupe le réglage du thème Noël, le quota effectif, la répartition des demandes par état et la file automatique des favoris. Le suivi affiche dix demandes par page, tous types confondus. Le job [jellyfin-watch](DOCS/AION.md#lectures-jellyfin) actualise les lectures des comptes actifs reliés une fois planifié dans Aion.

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

Avec Node 22.13 ou supérieur, les tests de collecte exécutent les requêtes du plugin sur SQLite en mémoire. Les tests métier utilisent un schéma PostgreSQL temporaire et des intégrations simulées. Le compte PostgreSQL de test doit pouvoir créer un schéma. Ils couvrent les permissions, révocation, saisons, priorité basse VIP, quota concurrent, quota partagé jeux/séries, jeux persistés, délai et traitement des favoris, Radarr existant non surveillé, protection des mutations JSON, la bascule des sections coupées et le suivi Radarr jusqu’à l’index Jellyfin.

Pour les tests navigateur, démarrez Astria avec `APP_URL=http://localhost:3100` sur le port 3100 et une base réservée aux tests, puis lancez `npm run test:e2e` avec Chrome installé. Les captures en 390, 1 284 et 1 440 px sont dans `test-results/screenshots/`.

Le correctif `effect@3.22.1` est imposé uniquement sous `@prisma/config` pour corriger [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw) sans rétrograder Prisma. Revoir cet override lorsque Prisma intègre une version corrigée.

Voir [DOCS/SECURITY.md](DOCS/SECURITY.md) pour les contrôles et leurs limites. Les contrats d’API de référence sont [RomM](https://docs.romm.app/latest/API-and-Development/API-Reference/), [Sonarr](https://sonarr.tv/docs/api/), [Radarr](https://radarr.video/docs/api/) et [Gotify](https://gotify.net/api-docs).
