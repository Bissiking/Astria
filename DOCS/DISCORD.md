# Astria 0.5.1 — Nouveautés Jellyfin sur Discord

## Mise en service

1. Sauvegarder PostgreSQL. Préparer la nouvelle version avec `npm ci` et `npm run build`, puis exécuter `npm run db:deploy` avant de redémarrer Astria. La migration `20261226010000_discord_announcements` crée le registre des annonces. Le canal est désactivé par défaut.
2. Vérifier que le job Aion `jellyfin-index` fonctionne et que l’index global est à jour. Aucun nouveau job à ajouter.
3. Dans les paramètres du salon Discord, ouvrir **Intégrations → Webhooks**, créer un webhook dédié et copier son URL. Choisir un salon dont tous les membres peuvent connaître les titres de la bibliothèque globale, y compris les titres réservés à certains profils Jellyfin.
4. Dans **Administration → Notifications → Discord**, coller l’URL. Le droit `settings.manage` est requis. Sélectionner les films, les séries ou les deux, puis choisir les éléments à afficher. Vérifier les onglets **Film** et **Série** de l’aperçu.
5. Enregistrer avec les annonces désactivées. Cliquer sur **Envoyer un test** pour publier dans le salon l’exemple sélectionné, identifié par la mention TEST. L’aperçu seul ne publie rien. Le test utilise les options enregistrées et ne consomme aucune annonce.
6. Cocher **Annoncer les nouveautés Jellyfin**, puis enregistrer. Vérifier le prochain ajout réel après une exécution réussie de l’index.

Les réglages sont conservés dans PostgreSQL sous `notifications.discord`. Aucun paramètre Discord à ajouter au fichier d’environnement. Le webhook est chiffré avec une clé dérivée du secret d’authentification existant. Toutes les instances doivent partager ce secret. Après rotation, saisir de nouveau l’URL. Un champ vide conserve le webhook enregistré. Sa suppression dans Astria désactive les annonces. Pour révoquer l’adresse elle-même, supprimer aussi le webhook dans Discord.

## Règles d’envoi

- Les titres déjà indexés à l’activation sont ignorés. Si l’index global n’existe pas encore, le premier passage réussi sert de référence silencieuse.
- Seuls les films et séries de l’index global avec identifiant TMDB sont concernés. Les demandes, les disponibilités forcées dans Astria et les bibliothèques individuelles ne déclenchent aucun envoi. Un premier épisode réel et numéroté suffit pour annoncer une série. Le nombre d’épisodes reflète l’index au moment de la publication.
- Le registre conserve une clé par type et identifiant TMDB. Plusieurs versions, de nouvelles saisons, un retrait suivi d’un réimport ou deux synchronisations simultanées ne doivent pas republier le même titre. Une correction de l’identifiant TMDB peut être perçue comme un nouveau titre.
- Après validation de l’index, Astria publie au maximum un message de cinq fiches par passage. Les titres restants attendent les passages suivants. Une désactivation, un changement de webhook ou le retrait d’une catégorie annule les annonces en attente concernées. Le registre est conservé.
- Le titre ouvre la fiche Astria via l’adresse publique de l’application. Les images, le synopsis, la durée, les genres et la note TMDB dépendent des métadonnées disponibles. Si TMDB ne répond pas, le titre Jellyfin peut être utilisé seul. Aucune note personnelle, identité de demandeur ou donnée de lecture n’est envoyée.

## Diagnostic

Le bloc Discord affiche le dernier état et le nombre de titres en attente. L’encart est une simulation du rendu, susceptible de varier selon le client Discord. Les mentions automatiques sont désactivées.

Astria demande une [confirmation du webhook Discord](https://docs.discord.com/developers/resources/webhook#execute-webhook) et réserve les titres avant l’envoi. Une [limitation HTTP 429](https://docs.discord.com/developers/topics/rate-limits) reporte le lot au prochain passage après le délai indiqué. Si Discord refuse la requête, vérifier le webhook et tester le salon. Si la connexion est interrompue, vérifier le salon avant toute intervention. Astria ne renvoie pas automatiquement un message dont la réception est incertaine. Ce choix limite les doublons au prix d’une annonce potentiellement manquée.

Pour contrôler les volumes sans lire le webhook, utiliser cette requête en lecture seule.

```sql
SELECT status, count(*) AS titres, max("updatedAt") AS derniere_modification
FROM "DiscordAnnouncement"
GROUP BY status
ORDER BY status;
```

| État | Signification |
| --- | --- |
| SKIPPED | Titre de référence, exclu ou retiré |
| PENDING | En attente du prochain passage éligible |
| SENDING | Réservé pour envoi, à vérifier si cet état persiste après une interruption |
| SENT | Discord a confirmé l’envoi |
| FAILED | Requête refusée |
| UNKNOWN | Envoi non confirmé |

Conserver ce registre lors des sauvegardes. Une purge ferait perdre la mémoire des titres retirés de la bibliothèque.
