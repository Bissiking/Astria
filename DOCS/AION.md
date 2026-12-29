# Jobs Aion

Aion crée les planifications, déclenche les jobs et conserve leurs exécutions. Astria exécute les traitements et publie les résultats. Depuis la 0.5.2, Aion déclenche le calcul des recommandations. Retirer toute programmation externe des anciennes promotions de favoris.

## Raccordement du nœud Astria

1. Appliquer `npm run db:deploy`. La migration annule les anciens lancements locaux en attente. L’historique et les index restent consultables.
2. Générer `AION_NODE_TOKEN` (32 caractères aléatoires minimum) côté Astria. Dans Aion, créer le nœud `astria` avec l’URL d’Astria accessible depuis Aion, le même secret dans le champ **Clé API du nœud**, et le chemin de santé `/health`.
3. Synchroniser les jobs du nœud dans Aion. Aion lit `GET /api/aion/manifest` et `GET /api/aion/jobs`, puis appelle `POST /api/aion/jobs/{slug}/start` avec `Authorization: Bearer <AION_NODE_TOKEN>`. Chaque appel retourne le résultat final, l’identifiant d’exécution, le code de sortie et les logs. Aion exécute les lancements manuels en arrière-plan de sa propre interface.
4. Programmer et lancer les jobs depuis Aion. Les fréquences ci-dessous servent de réglages de départ. Le timeout d’Aion et celui du reverse proxy doivent laisser le traitement se terminer. Prévoir jusqu’à 600 s pour Jellyfin et les recommandations, 300 s pour Radarr et 60 s pour le nettoyage.

| Job | Planification dans Aion |
| --- | --- |
| `jellyfin-index` | Toutes les heures à la minute 0. Si l’instance Aion est en UTC, ce cron tombe aussi à 7 h heure de Paris les jours de scan, été comme hiver. |
| `jellyfin-watch` | Toutes les heures à la minute 20, après l’index. |
| [`jellyfin-playback-sync`](WRAPPED.md) | Toutes les heures à la minute 30, cron `30 * * * *`. Synchroniser le nœud puis programmer le job dans Aion. |
| [`taste-profile-sync`](TASTE.md) | Toutes les 15 minutes, cron `10,25,40,55 * * * *`. Synchroniser le nœud, programmer puis lancer une première fois. |
| `radarr-movies` | Toutes les cinq minutes si Radarr est configuré. |
| `cleanup` | Une fois par jour. |
| `cleanup-preview` | Lancement manuel uniquement. |

`AION_URL` ajoute un lien vers les jobs dans l’administration Astria. Pour y afficher aussi la programmation, renseigner l’ID numérique du nœud dans `AION_NODE_ID` et une clé d’application Aion dans `AION_STATUS_API_KEY`. Astria utilise cette dernière côté serveur pour lire `GET /api/v1/jobs?node_id=…`. Elle est distincte du jeton du nœud et du jeton de push. Le journal Astria et le dernier index valide restent visibles lorsque la lecture de la planification échoue.

### Nœud dégradé et aucun job

Dans les réglages du nœud, renseigner l’origine d’Astria (par exemple `https://astria.mhemery.fr`) dans **URL de l’API du module** et `/health` dans **Endpoint de santé**. La carte Aion affiche les deux champs ensemble.

`GET /health` vérifie la santé d’Astria sans authentification. Pour découvrir les jobs, Aion doit aussi recevoir `200` sur `GET /api/aion/manifest` et `GET /api/aion/jobs` avec le jeton du nœud. En cas de `401`, vérifier que `AION_NODE_TOKEN` est chargé dans le processus Astria de l’instance visée et que sa valeur correspond au champ **Clé API du module**. Redémarrer Astria après modification de son environnement, puis cliquer sur **Sync jobs** dans Aion. Une synchronisation réussie découvre sept jobs, dont la simulation. Les configurations Jellyfin, Radarr et TMDB déterminent si leurs jobs sont actifs.

## Index Jellyfin

- Le worker parcourt toutes les pages en lecture seule. Il rapproche les films et séries par identifiant TMDB et les albums par identifiant Deezer. Pour les épisodes, il utilise le parent et les numéros de saison et d’épisode Jellyfin. Il ignore les entrées virtuelles et déduplique les versions et les épisodes.
- Les nombres d’épisodes attendus viennent des saisons ordinaires de TMDB. Une série est complète lorsque toutes ces saisons le sont. Une saison partielle conserve l’état de suivi de sa demande. Une demande refusée libère son périmètre. Une erreur d’envoi reste récupérable par le renvoi de la même demande depuis l’administration. Astria ne propose pas de statut d’annulation de demande distinct. L’annulation d’une tâche de workflow a sa propre signification.
- Un compte relié reçoit l’instantané filtré par son identifiant Jellyfin. Les comptes non reliés reçoivent le périmètre global, conformément au catalogue historique. Tant que le périmètre d’un compte relié n’a pas été indexé, sa disponibilité est inconnue. Les changements de visibilité Jellyfin se reflètent au prochain index réussi.
- Le worker publie tous les périmètres dans une seule transaction après lecture et validation des pages. Une erreur en cours de lecture conserve l’index précédent. Les actions de forçage modifient une table distincte et sont journalisées. Retirer un forçage rétablit l’observation Jellyfin, et seules les observations réelles clôturent automatiquement les demandes.

## Lectures Jellyfin

À partir de la 0.4.3, synchroniser les jobs du nœud Astria dans Aion et planifier `jellyfin-watch` avec `20 * * * *` (suggestion, timeout de 600 s). Ce job utilise les mêmes paramètres Jellyfin que l’index. Un lancement manuel dans Aion permet de vérifier le résultat dans **Administration → Jobs Aion → Lectures Jellyfin**.

Seuls les comptes actifs déjà reliés sont lus, un par un. Les lectures datant de moins d’une minute depuis la dernière synchronisation sont ignorées. Chaque instantané complet remplace celui de son compte en transaction. Une réponse incomplète, plus de 50 000 entrées ou une association modifiée empêchent cette écriture. Les autres comptes continuent et Aion signale un échec en cas de problème. Le journal Astria conserve les nombres de comptes actualisés, ignorés et en échec, sans titres ni identifiants.

Le profil utilise l’index Jellyfin du compte pour retrouver la fiche TMDB d’un film ou d’une série. Un épisode renvoie à sa série via `SeriesId`. Sans correspondance, le titre reste visible sans lien. La date de dernière lecture et le compteur ne permettent pas de dater chaque séance.

## Suivi des films Radarr

Avec `RADARR_URL` et `RADARR_API_KEY`, Astria lit l’inventaire et toutes les pages de la file Radarr à chaque passage déclenché par Aion. Le rapprochement se fait par identifiant TMDB. Un état `downloading` correspond à un téléchargement actif. Pour estimer un ajout à Jellyfin, Astria utilise la présence d’un fichier importé côté Radarr et l’heure de son import si Radarr la fournit. L’index Jellyfin du compte reste la référence pour la disponibilité. Une erreur de lecture Radarr conserve les dernières observations réussies. [API Radarr v3](https://radarr.video/docs/api/)

Les scans Jellyfin démarrent les lundis, mercredis et vendredis à **6 h 45**, heure de Paris. Un film importé avant le scan et encore absent de Jellyfin reçoit une estimation à **7 h**. Un import après le départ du scan passe au créneau suivant. Avec la planification ci-dessus, Aion déclenche l’index à 7 h ces trois jours. Dès que l’index confirme la présence du film, la fiche indique **Sur Jellyfin**.

## Nettoyage

Le job quotidien et sa simulation utilisent les mêmes critères. Le journal indique séparément le nombre d’exécutions et de baux éligibles ou supprimés.

| Catégorie | Critère de suppression |
| --- | --- |
| Exécutions Aion autonomes | Tâches Jellyfin, Radarr et nettoyage terminées, annulées ou en échec depuis plus de 30 jours, sans demande rattachée. Le dernier passage et le dernier succès de chaque job sont conservés. Les tâches en attente ou en cours sont exclues. |

La rétention des audits, notifications, demandes et historiques associés, favoris, lectures Jellyfin, anciens périmètres d’index et instantanés de releases reste à décider. Le nettoyage automatique les exclut.
