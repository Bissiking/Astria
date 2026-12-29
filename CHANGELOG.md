## 0.5.2 — Pour vous

- La page lit les sélections préparées en arrière-plan et conserve le dernier résultat en cas de panne TMDB.
- Les titres masqués disparaissent immédiatement. Le classement diversifie les équipes et compte chaque titre source une seule fois pour mesurer la quantité d’avis.
- [Synchroniser et programmer le job Aion taste-profile-sync](DOCS/TASTE.md), puis lancer un premier calcul. Aucune nouvelle migration depuis la 0.5.1.

## 0.5.1 — Annonces Discord

- Administration → Notifications accueille les annonces Jellyfin avec aperçu interactif, test du salon et webhook chiffré en base.
- Le premier épisode déclenche une seule annonce par série. Les titres déjà indexés, copies et réimports restent silencieux.
- [Appliquer la migration et configurer Discord](DOCS/DISCORD.md). La planification Aion reste inchangée.

## 0.5.0 — Taste Engine

- Collection de favoris filtrable, limitée à 500 titres. Les saisons sont regroupées par série et les favoris en file sont conservés.
- Notes personnelles privées par défaut, moyenne des votes publics Astria et notes TMDB distinctes.
- « Pour vous » propose des films et séries avec explications et masquage réversible. Les statistiques annuelles de goûts restent internes.
- Fin automatique de Noël le 1er janvier 2027 à minuit à Paris, avec rattrapage au démarrage.
- [Arrêter le worker des favoris avant la migration](DOCS/TASTE.md). Les planifications Jellyfin restent inchangées.

## 0.4.4 — Wrapped Foundation

- Collecte des séances de films et épisodes via Playback Reporting 19.0.0.0, déduplication et reprise par compte.
- Statistiques annuelles côté serveur et diagnostic agrégé dans Administration → Jobs Aion.
- Migration `20261225190000_wrapped_playback`. [Vérifier le plugin et programmer le job à la minute 30](DOCS/WRAPPED.md).

## 0.4.3

- Thème Noël à l’échelle du portail, réglable uniquement depuis Mon compte.
- Suivi chronologique de dix demandes par page, tous types confondus.
- Profil personnalisé, répartition des demandes, quota effectif et gestion de la file des favoris.
- Lectures reliées aux fiches du catalogue. Synchroniser puis planifier [jellyfin-watch dans Aion](DOCS/AION.md#lectures-jellyfin). Aucune migration supplémentaire.

## 0.4.2

- Les affiches et le bouton indiquent « Demande en cours » dès qu’un compte a demandé le film. Le suivi détaillé reste personnel.
- Deux demandes simultanées pour le même film ne créent plus de doublon entre comptes.

## 0.3.0

- Demandes de séries : saisons couvertes exclues, demandes globales en cours protégées, nouvelle tentative après refus avec historique conservé.
- VIP : statut effectif dans l'administration et nom doré, rôle Kyros et override manuel conservés.
- Catalogue films : défilement progressif, cache Next.js existant, mutualisation des appels, limite locale de 5 appels/s et arrêt sur HTTP 429. Aucun Redis ajouté.
- Migration Prisma : `20261204210000_series_request_attempts`.

# Changelog

## 0.2.1 — 1er décembre 2026

- Ajout de l’authentification qBittorrent par clé API Bearer, prioritaire lorsqu’elle est configurée. Le test de connexion signale un refus de la clé.
- Compatibilité avec les connexions par formulaire HTTP 204 et les cookies `QBT_SID_<port>` de qBittorrent 5.3.1, en plus de HTTP 200 et du cookie `SID`.
- Renouvellement partagé de la session lorsque des lectures concurrentes détectent son expiration.
- Mise à jour du diagnostic dans l’administration et ajout des tests de non-régression et du [guide de déploiement](DOCS/DEPLOIEMENT-0.2.1.md).
