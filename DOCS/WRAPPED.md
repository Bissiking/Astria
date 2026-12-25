# Astria Wrapped Foundation · 0.4.4

## Mise en service

1. Vérifier les associations des comptes actifs dans Astria. Une association donne accès à tout l’historique disponible de cet identifiant Jellyfin. Vérifier le fuseau du processus Jellyfin, confirmé ici à `Europe/Paris`.
2. Sauvegarder PostgreSQL, déployer le code, générer le client avec `npm run db:generate` et appliquer `npm run db:deploy` avant de démarrer la nouvelle version. La migration `20261225190000_wrapped_playback` ajoute deux tables et une purge sur changement de liaison. Elle n’importe aucune séance.
3. Depuis l’environnement serveur Astria, exécuter `npm run playback:check`. La commande utilise `JELLYFIN_URL` et `JELLYFIN_API_KEY`, vérifie le plugin actif et lit un agrégat. La sortie indique la version et la première date du rapport films et épisodes, éventuellement vide. Un refus 401/403 indique que la clé serveur ne permet pas cette lecture. Ne pas exposer cette clé au navigateur.
4. Dans Aion, synchroniser les jobs du nœud Astria. Vérifier que les six jobs sont découverts. Lancer manuellement **Séances Playback Reporting** pour importer l’historique. Prévoir un délai HTTP de 600 secondes. Le profil conserve son job `jellyfin-watch`.
5. Programmer **jellyfin-playback-sync** avec `30 * * * *`, concurrence interdite et rattrapage immédiat. La découverte seule ne crée aucune programmation. Autre possibilité après découverte, lancer `npm run playback:schedule` avec `AION_URL`, `AION_NODE_ID` et une clé temporaire `AION_SCHEDULE_API_KEY` autorisée pour `jobs.read` et `jobs.schedule`. La commande contrôle le plugin puis applique ce cron au seul job ciblé et affiche la prochaine exécution. Garder la clé de lecture `AION_STATUS_API_KEY` limitée à la consultation.
6. Dans **Administration → Jobs Aion**, contrôler le dernier succès, la prochaine échéance dans Aion, le nombre importé, le total stocké et les anomalies. Le statut du plugin vient du dernier passage. Le début du rapport peut différer de la première séance stockée car seuls les comptes actifs reliés sont importés.

### Vérification réelle à réaliser sur l’instance

- [ ] Contrôle v19 réussi et premier import terminé. Vérifier la couverture des comptes attendus.
- [ ] Comparer sur un échantillon autorisé l’identifiant du média, l’heure locale et la durée avec le rapport TSV. Ne pas copier le TSV dans Git. Le chemin communiqué est `/mnt/backups/playback-reporting`, avec deux ans de rétention et cinq sauvegardes côté plugin.
- [ ] Relancer sans nouvelle activité. Le total doit rester stable. Une durée peut évoluer pour une séance en cours.
- [ ] Vérifier une lecture de film et un épisode après le prochain passage automatique à la minute 30. Contrôler les erreurs de rapprochement et les lignes illisibles.
- [ ] Contrôler le premier passage après le changement d’année et les heures de part et d’autre de minuit.

## Contrat et reprise

Le [tag v19](https://github.com/jellyfin/jellyfin-plugin-playbackreporting/tree/v19) correspond au commit `814e507d06bf2f8186fabc182401333ae24d5394`. Le [contrôleur](https://github.com/jellyfin/jellyfin-plugin-playbackreporting/blob/v19/Jellyfin.Plugin.PlaybackReporting/Api/PlaybackReportingActivityController.cs#L513-L558) exige des droits élevés. Astria vérifie le GUID, le statut actif et la version exacte via `GET /Plugins`. Il appelle ensuite `POST /user_usage_stats/submit_custom_query` avec des SELECT prédéfinis et `ReplaceUserId=false`. Aucun SQL libre ne vient du client. L’API renvoie `colums`, `results` et `message`. Le plugin lui-même peut journaliser le SQL et donc le GUID filtré. Restreindre l’accès à ses logs.

La [table PlaybackActivity](https://github.com/jellyfin/jellyfin-plugin-playbackreporting/blob/v19/Jellyfin.Plugin.PlaybackReporting/Data/ActivityRepository.cs) fournit les séances. Les compteurs natifs Jellyfin ne participent jamais à la collecte. Les sauvegardes TSV restent hors du traitement. Une séance absente du plugin et des imports précédents ne peut pas être reconstituée.

- Chaque compte dispose d’un point de reprise. Le premier passage lit tout le rapport disponible par pages de 500. Un plafond de rowid fige la borne haute. Les passages suivants relisent les lignes ajoutées et une fenêtre couvrant au moins les 48 heures précédant le dernier succès du compte. Tous les jours ou après recul de la borne, une relecture complète récupère les corrections et les restaurations.
- La clé de séance associe le compte Astria, les identifiants Jellyfin du compte et du média, et la date source exacte, fractions comprises. Le rowid ne sert qu’à la pagination et à la reprise. La durée est corrigée sur place. Deux lignes impossibles à distinguer avec cette clé comptent une seule fois.
- Les pages valides sont durables. Un échec laisse le curseur du compte inchangé. Le passage suivant rejoue les pages sans doublon. Une ligne invalide laisse les autres séances valides passer et signale un échec. Contrôler le rapport source si cette anomalie persiste. Après un arrêt brutal, le bail Aion existant peut bloquer la reprise pendant deux heures.
- Les métadonnées sont lues par groupes dans le périmètre Jellyfin de chaque compte. Les identifiants TMDB de l’épisode et de sa série restent distincts. L’index personnel fournit un repli pour les films et séries. Le libellé v19 peut fournir le nom de série et les numéros positifs. Aucun rapprochement TMDB par simple similarité de titre. Une indisponibilité des métadonnées est comptée et la relecture quotidienne réessaie.
- La disparition du média ou l’expiration de la rétention du plugin conserve la séance et ses métadonnées dans Astria. Le changement ou le retrait de l’association purge les séances et le curseur du compte. La suppression du compte les efface en cascade. La désactivation suspend la collecte et l’accès. Ces opérations ne modifient jamais le plugin ni ses sauvegardes. Une liaison ultérieure importe à nouveau les données encore présentes chez Jellyfin.
- Les journaux du job exposent des totaux et des codes d’erreur. Les noms de clients, appareils et adresses réseau ne sont pas collectés. Le diagnostic reste réservé aux administrateurs et gestionnaires des paramètres.

## Conventions du moteur annuel

`myWrappedYear` dans `src/modules/wrapped/annual.ts` prend le compte de la session authentifiée et vérifie la liaison courante. Aucun écran Wrapped ni endpoint public supplémentaire.

La [v19 enregistre l’heure locale](https://github.com/jellyfin/jellyfin-plugin-playbackreporting/blob/v19/Jellyfin.Plugin.PlaybackReporting/EventMonitorEntryPoint.cs#L249-L263) sans décalage explicite pour les nouvelles séances. Astria conserve la chaîne source et utilise les règles IANA de Paris pour calculer l’instant UTC. Une heure répétée ou inexistante garde un instant UTC nul. Elle reste signalée et comptée à l’heure inscrite dans le fuseau source, exclue des conversions incertaines vers un autre fuseau.

Seules les durées strictement positives alimentent les statistiques. La durée rapportée en secondes est attribuée au jour et à l’année de début, y compris si la séance traverse minuit. Les pauses ne sont pas datées dans le rapport. Aucune fin de visionnage n’est déduite. Les tops et la journée la plus active sont classés par secondes puis par nombre de séances. Chaque genre reçoit la durée complète du titre, ces durées ne s’additionnent donc pas entre genres. Les mois commencent en janvier, les jours en lundi et les heures à 0. Les médias distincts utilisent TMDB ou le couple série et numéros, puis l’identifiant Jellyfin si nécessaire. Plusieurs éditions sans correspondance peuvent augmenter le nombre de titres distincts.

## Validation locale

`npm test` utilise PostgreSQL éphémère, SQLite en mémoire sous Node 22.13+ et des réponses HTTP simulées. Les contrôles portent sur le contrat, la pagination, la reprise, les durées, le cloisonnement, les suppressions, le changement d’année et le changement d’heure. La disponibilité de production et le calendrier Aion réel restent à contrôler séparément.
