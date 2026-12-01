# Mise à jour d’Astria 0.2.1 en production

Depuis le répertoire du projet Compose existant, récupérez la révision du correctif avec le processus de livraison habituel. Gardez le nom du projet Compose, le fichier d’environnement et l’overlay utilisés pour le déploiement actuel. L’overlay `compose.production.yml` est propre au déploiement et absent du dépôt. Le correctif ne nécessite aucune migration de base.

## 1. Configurer l’authentification

Dans le fichier d’environnement de production existant, conservez `QBITTORRENT_URL=http://gluetun:8080`. Renseignez `QBITTORRENT_API_KEY` avec la clé générée dans les préférences WebUI de qBittorrent 5.3.1. Pour conserver la connexion par session, laissez la clé vide et conservez `QBITTORRENT_USERNAME` et `QBITTORRENT_PASSWORD`. Gardez les protections WebUI actives.

Vérifiez que le service Astria de `compose.production.yml` reçoit ce fichier à travers `env_file`, ou qu’il transmet explicitement les quatre variables dans son bloc `environment`. Complétez le bloc existant si nécessaire.

```yaml
environment:
  QBITTORRENT_URL: ${QBITTORRENT_URL:-}
  QBITTORRENT_API_KEY: ${QBITTORRENT_API_KEY:-}
  QBITTORRENT_USERNAME: ${QBITTORRENT_USERNAME:-}
  QBITTORRENT_PASSWORD: ${QBITTORRENT_PASSWORD:-}
```

Le fichier `.env` sert par défaut à l’interpolation Compose. Le service doit déclarer comment ses variables sont injectées dans le conteneur. Un mapping `environment` prend le dessus sur une valeur issue d’`env_file`. [Documentation Docker](https://docs.docker.com/compose/how-tos/environment-variables/set-environment-variables/) · [Priorité des variables Compose](https://docs.docker.com/compose/how-tos/environment-variables/envvars-precedence/)

## 2. Mettre à jour uniquement Astria

Les commandes suivantes utilisent un shell POSIX. Ajoutez les options `-p` et `--env-file` à la fonction si le déploiement actuel les utilise. Remplacez `astria` par le nom du service web indiqué par `dc config --services`.

```sh
dc() { docker compose -f docker-compose.yml -f compose.production.yml "$@"; }
dc config --quiet
dc config --services
ASTRIA_SERVICE=astria
```

Si le service est construit sur place avec `build:`, reconstruisez-le depuis les sources 0.2.1.

```sh
dc build "$ASTRIA_SERVICE"
```

Si le service utilise une image publiée, sélectionnez dans l’overlay l’image 0.2.1 publiée par votre pipeline, puis téléchargez-la.

```sh
dc pull "$ASTRIA_SERVICE"
```

Après le build ou le pull, recréez uniquement le service Astria. [Documentation Docker](https://docs.docker.com/compose/how-tos/production/)

```sh
dc up -d --no-deps --force-recreate --no-build "$ASTRIA_SERVICE"
dc ps "$ASTRIA_SERVICE"
```

## 3. Vérifier la connexion

Vérifiez la configuration dans le conteneur. Cette commande affiche uniquement le mode d’authentification et confirme l’adresse interne attendue.

```sh
dc exec -T "$ASTRIA_SERVICE" node -e '
const e = process.env;
const mode = e.QBITTORRENT_API_KEY?.trim() ? "clé API"
  : e.QBITTORRENT_USERNAME && e.QBITTORRENT_PASSWORD ? "session WebUI" : "";
if (e.QBITTORRENT_URL !== "http://gluetun:8080" || !mode) {
  console.error("Configuration qBittorrent absente ou inattendue");
  process.exit(1);
}
console.log("Configuration qBittorrent injectée (" + mode + ")");
'
```

Dans **Administration → qBittorrent**, cliquez sur **Tester la connexion** et vérifiez que le test réussit et que l’état global s’affiche.
