# Astria 0.5.2 — Pour vous

## Activation depuis la 0.5.1

La version réutilise les tables existantes. Aucune migration supplémentaire. Après mise à jour du serveur, vérifier la configuration TMDB puis synchroniser les jobs du nœud Astria dans Aion. Programmer `taste-profile-sync` avec le cron `10,25,40,55 * * * *` et un délai maximal de 600 secondes. Le déclencher une première fois puis vérifier **Administration → Jobs Aion → Recommandations Pour vous**. Le manifeste propose cette fréquence. La planification effective dépend d’Aion.

Le passage à la minute 40 suit les lectures Jellyfin de la minute 20 et les séances de la minute 30. Les autres passages prennent en compte les modifications de goûts entre deux synchronisations. Les six jobs existants conservent leurs horaires.

## Affichage et recalcul

- L’ouverture de `/pour-vous`, le masquage et le rétablissement lisent uniquement la base Astria pour les recommandations. Les images du catalogue restent chargées séparément. Chaque sélection contient jusqu’à 24 films et 24 séries. Les 12 premiers de chaque type encore pertinents sont affichés après exclusion des lectures, notes, favoris et titres masqués. Les disponibilités et demandes sont relues à chaque visite.
- Les nouveaux comptes bénéficient des dernières tendances communes, sans affinité personnelle. Avant la toute première synchronisation, si aucune sélection ne préexiste, des liens vers les catalogues permettent de continuer. En cas de panne ou d’arrêt du job, le dernier résultat reste lisible. Vérifier la date affichée.
- Un changement d’avis conserve les titres proposés et retire les scores et explications devenus obsolètes. Les changements de visibilité seuls conservent le classement. Un changement de compte Jellyfin efface la sélection liée. Chaque publication vérifie que le compte et ses préférences correspondent toujours au calcul.
- Le job récupère une fois les tendances films et séries puis parcourt les comptes actifs. Il compare les goûts et les identifiants effectivement visionnés. Une synchronisation sans nouvelle lecture ne suffit pas à relancer le calcul. Un profil inchangé est renouvelé au bout de six heures. L’enrichissement des grandes collections reste progressif.
- Les exécutions concurrentes sont refusées. Après six minutes, le job termine le compte en cours puis reporte les suivants avec un curseur de reprise. Le journal indique les comptes actualisés, inchangés, reportés et en échec. Une panne des tendances préserve les sélections existantes. L’échec d’un profil laisse les autres continuer.

## Migration historique de la 0.4.4 vers la 0.5.0

1. Préparer l’artefact avec la version de Node du projet, `npm ci` et `npm run build`. Conserver la configuration TMDB existante. Aucune nouvelle clé.
2. Arrêter le processus supervisé `npm run queue:work`, retirer les appels à `queue:once` et à `POST /api/jobs/queue`, y compris tout cron externe. Attendre la fin du traitement en cours. Retirer `QUEUE_CRON_SECRET`.
3. Pendant la maintenance, arrêter les anciennes instances web et sauvegarder PostgreSQL. Relever les totaux de demandes par état et priorité et le nombre de favoris attendu avec la requête ci-dessous.
4. Sur la base cible, appliquer une seule fois `npm run db:deploy`. La transaction `20261225210000_taste_engine` verrouille Favorite, garde l’entrée la plus ancienne par compte et série et normalise sa portée à `all`. Elle conserve les films, les jeux et les titres en attente. Elle retire les indicateurs, le bail et les deux paramètres de promotion. Elle ne crée ni ne modifie de demande.
5. Comparer les totaux, démarrer la nouvelle version avec le superviseur habituel (`npm start`), vérifier `/health`, le compte, une fiche et `/pour-vous`. En cas de retour à la 0.4.4, restaurer ensemble la sauvegarde et le code précédent avant de rouvrir les écritures. Les anciennes intentions de promotion et les saisons fusionnées ne sont pas reconstructibles depuis le nouveau schéma.

```sql
SELECT status, priority, count(*) FROM "Request" GROUP BY status, priority ORDER BY 1, 2;
SELECT count(*) AS favoris_attendus FROM (
  SELECT DISTINCT "userId", "mediaType", "externalId",
    CASE WHEN "mediaType" = 'tv' THEN 'all' ELSE "scopeKey" END
  FROM "Favorite"
) AS titres;
-- Après la migration, comparer avec le nombre attendu.
SELECT count(*) FROM "Favorite";
```

**En 0.5.0**, Aion conservait ses six jobs. La file de favoris utilisait un processus et une route indépendants du manifeste. Retirer toute programmation personnalisée qui les invoquait. Actualiser le manifeste pour les libellés de nettoyage. `cleanup` et `cleanup-preview` ignorent désormais le bail supprimé. Depuis la 0.5.2, programmer également les recommandations comme indiqué plus haut. Conserver notamment `jellyfin-watch` et `jellyfin-playback-sync` à leurs fréquences actuelles.

## Préférences et confidentialité

Le cœur ajoute ou retire un titre sans consommer de quota. Un verrou sur le compte protège le plafond de 500 entrées. La collection affiche 12 favoris par page. Les jeux restent consultables et exclus du profil cinéma.

Les fiches distinguent la note et les votes TMDB sur 10, les étoiles personnelles sur 5 et la moyenne Astria sur 5. Chaque nouvelle note est privée. La modification conserve la visibilité choisie pour le titre. Publier l’inclut dans la moyenne des comptes actifs, sans liste de votants. Un vote public isolé est donc déductible. Supprimer la note efface aussi ses changements datés. Toutes les actions utilisent le compte actif de la session.

## Sélection

- Les candidats proviennent des tendances, des recommandations TMDB attachées aux titres appréciés et des [filmographies TMDB](https://developer.themoviedb.org/reference/person-combined-credits). Les favoris, notes, masquages et lectures restent dans Astria. Les requêtes TMDB portent sur les identifiants de titres et de personnes.
- Les titres notés, favoris, masqués ou déjà rencontrés dans les lectures sont exclus. Les épisodes sont rapprochés de leur série. Le rapprochement utilise uniquement l’index du compte lié et ses séances de durée positive. Une séance ne prouve ni l’appréciation ni la fin du titre.
- Les poids de `src/modules/taste/engine.ts` sont 25 pour les notes, 25 pour les genres, 15 pour les lectures associées à un avis explicite, 10 pour les acteurs, 10 pour les réalisateurs et créateurs, 10 pour les thèmes et collections, 5 pour les favoris. Les notes 1 et 2 réduisent les affinités, 3 est neutre, 4 et 5 les augmentent. Une note explicite prime sur le cœur.
- Le calcul normalise les poids sur les correspondances observables et atténue les indices isolés. L’affinité sur 100 sert au classement. Aucune probabilité de satisfaction n’est estimée. Sans correspondance, la carte reste sans score. Un titre apprécié compte une seule fois dans le nombre de sources, même si plusieurs critères correspondent. Le choix successif réduit la répétition des genres, franchises, réalisateurs, créateurs et acteurs principaux. « Pas intéressé » masque le titre pour ce compte jusqu’au rétablissement ou à sa notation.
- Les fiches TMDB publiques sont réutilisées pendant sept jours. Pour chaque profil recalculé, le moteur demande au plus deux filmographies, six fiches de profil et quatre fiches candidates par type avant les caches et reprises du client. Une première évaluation détermine quelles fiches enrichir en priorité.

## Wrapped et Noël

`myTasteYear` dans `src/modules/wrapped/taste.ts` agrège les dernières notes attribuées dans l’année, leur chronologie et les contributions positives aux acteurs, créateurs et genres. Les favoris encore présents sont datés à l’ajout. Les découvertes sont les premières séances datables observées dans l’historique disponible par titre TMDB. La couverture dépend de la rétention et des métadonnées. Le fuseau par défaut est Europe/Paris. Aucune interface Wrapped.

À minuit le 1er janvier 2027 à Paris, les rendus et actions bloquent Noël. Les onglets ouverts demandent un rafraîchissement, également au retour de veille. Le serveur réinitialise les préférences à l’échéance ou au démarrage suivant et réessaie en cas d’indisponibilité PostgreSQL.

## Recette

Exécuter `npm run lint`, `npm run typecheck`, `npm test` sur PostgreSQL de test puis `npm run build`. Les schémas éphémères et les réponses simulées couvrent notamment la migration, les quotas, la confidentialité, l’isolation Jellyfin, le cache et le changement d’année. Sur l’instance de recette connectée, vérifier les affiches et notes contre une fiche réelle, les crédits, l’état Jellyfin et la disponibilité des demandes. Publier puis retirer une note entre deux comptes de test. Vérifier la restauration d’un titre masqué et l’absence de création de demande lors de l’ajout d’un cœur.

### Résultats locaux du 25 décembre 2026

- Migration appliquée sur PostgreSQL depuis la 0.4.4. Prisma ne détecte aucun écart de schéma. Les données de migration avec doublons ont été contrôlées dans un schéma temporaire.
- 44 tests réussis, aucun ignoré. TypeScript, ESLint et compilation Next.js réussis.
- Parcours Chrome ciblés avec deux sessions de test à 390, 1 024 et 1 440 px sur la fiche, le compte et « Pour vous ». Aucun débordement horizontal constaté. Publication, modification, suppression, retrait de favori, masquage et restauration vérifiés. Les fiches simulées utilisaient le rendu de secours sans affiche.
- La suite Playwright complète, les fournisseurs réels et le passage réel à minuit restent hors de cette recette locale. Le changement d’année a été testé avec des dates injectées.

### Recette locale de la 0.5.2 du 29 décembre 2026

- Build Next.js, TypeScript, ESLint et 49 tests réussis, avec PostgreSQL local. Le contrôle couvre le verrou entre exécutions, les comptes inactifs, le cache commun sans note personnelle, les exclusions, la non-répétition des sources et la conservation du cache après une erreur.
- Sur le build local, deux sessions Chrome avec TMDB simulé. Après initialisation, les 24 cartes étaient présentes à 390 et 1 440 px. Avec une réponse HTTP 401 simulée après trois secondes, la navigation jusqu’à la présence des cartes dans le DOM a pris 88 ms pendant le job et 78 ms après son échec. Mesures ponctuelles hors téléchargement des images. Aucun appel à l’API TMDB lors de l’ouverture, du masquage ou du rétablissement.
- L’endpoint Aion local a refusé un lancement sans jeton. L’administration a affiché l’erreur de tendances et le journal. Le planificateur Aion distant, les fournisseurs réels et les performances de production restent à vérifier.
