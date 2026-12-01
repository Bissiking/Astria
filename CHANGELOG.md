# Changelog

## 0.2.1 — 1er décembre 2026

- Ajout de l’authentification qBittorrent par clé API Bearer, prioritaire lorsqu’elle est configurée. Le test de connexion signale un refus de la clé.
- Compatibilité avec les connexions par formulaire HTTP 204 et les cookies `QBT_SID_<port>` de qBittorrent 5.3.1, en plus de HTTP 200 et du cookie `SID`.
- Renouvellement partagé de la session lorsque des lectures concurrentes détectent son expiration.
- Mise à jour du diagnostic dans l’administration et ajout des tests de non-régression et du [guide de déploiement](DOCS/DEPLOIEMENT-0.2.1.md).
