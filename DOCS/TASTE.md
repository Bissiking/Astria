# Astria 0.5.0 — Taste Engine

## Passage depuis la 0.4.4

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

**Aion** conserve ses six jobs. La file de favoris utilisait un processus et une route indépendants du manifeste. Retirer toute programmation personnalisée qui les invoquait. Actualiser le manifeste pour les libellés de nettoyage. `cleanup` et `cleanup-preview` ignorent désormais le bail supprimé. Aucun `taste-profile-sync` à programmer. Conserver notamment `jellyfin-watch` et `jellyfin-playback-sync` à leurs fréquences actuelles.

## Préférences et confidentialité

Le cœur ajoute ou retire un titre sans consommer de quota. Un verrou sur le compte protège le plafond de 500 entrées. La collection affiche 12 favoris par page. Les jeux restent consultables et exclus du profil cinéma.

Les fiches distinguent la note et les votes TMDB sur 10, les étoiles personnelles sur 5 et la moyenne Astria sur 5. Chaque nouvelle note est privée. La modification conserve la visibilité choisie pour le titre. Publier l’inclut dans la moyenne des comptes actifs, sans liste de votants. Un vote public isolé est donc déductible. Supprimer la note efface aussi ses changements datés. Toutes les actions utilisent le compte actif de la session.

## Sélection

- Les candidats proviennent des tendances, des recommandations TMDB attachées aux titres appréciés et des [filmographies TMDB](https://developer.themoviedb.org/reference/person-combined-credits). Les favoris, notes, masquages et lectures restent dans Astria. Les requêtes TMDB portent sur les identifiants de titres et de personnes.
- Les titres notés, favoris, masqués ou déjà rencontrés dans les lectures sont exclus. Les épisodes sont rapprochés de leur série. Le rapprochement utilise uniquement l’index du compte lié et ses séances de durée positive. Une séance ne prouve ni l’appréciation ni la fin du titre.
- Les poids de `src/modules/taste/engine.ts` sont 25 pour les notes, 25 pour les genres, 15 pour les lectures associées à un avis explicite, 10 pour les acteurs, 10 pour les réalisateurs et créateurs, 10 pour les thèmes et collections, 5 pour les favoris. Les notes 1 et 2 réduisent les affinités, 3 est neutre, 4 et 5 les augmentent. Une note explicite prime sur le cœur.
- Le calcul normalise les poids sur les correspondances observables et atténue les indices isolés. L’affinité sur 100 sert au classement. Aucune probabilité de satisfaction n’est estimée. Sans correspondance, la carte reste sans score. Le choix successif réduit la répétition des genres et franchises. « Pas intéressé » masque le titre pour ce compte jusqu’au rétablissement ou à sa notation.
- Le cache de sélection individuel dure trois heures au maximum avant recalcul à la consultation. Les actions de préférence l’invalident immédiatement. L’association Jellyfin et les dates de synchronisation participent à sa signature. Les disponibilités et demandes sont relues à part. Les métadonnées publiques sont rafraîchies après sept jours, avec repli sur la dernière fiche connue. Par calcul, deux listes de tendances, au plus deux filmographies, six fiches de profil et quatre fiches candidates par type peuvent être demandées avant les caches et reprises du client. L’enrichissement des grandes collections est progressif. Les journaux `[taste]` indiquent les volumes et indisponibilités sans contenu privé.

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
