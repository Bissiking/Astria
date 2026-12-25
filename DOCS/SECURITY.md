# Sécurité — modifications du 30 novembre 2026

Revue ciblée des sessions, autorisations, demandes, intégrations et nouveaux formulaires. Données sensibles : profils Kyros, historique individuel Jellyfin, secrets d’intégration, décisions admin. Frontières : navigateur → Next.js → PostgreSQL → services externes.

## Scénarios et protections

| Abus | Impact | Contrôle livré |
| --- | --- | --- |
| Session valide sans profil local ou compte désactivé | Consultation des demandes d’autres comptes | Relecture du compte actif dans les helpers API/pages, filtre propriétaire systématique dans l’API demandes |
| Ancien rôle admin dans le JWT | Maintien de droits révoqués | Résolution des rôles depuis PostgreSQL, overrides individuels et vérification dans chaque Server Action |
| Mutation depuis une origine étrangère ou métadonnées forgées | Création de demandes à l’insu du compte | Comparaison d’origine pour POST JSON, protection Next des Server Actions, corps JSON borné à 16 Kio, métadonnées TMDB relues au serveur |
| Créations concurrentes ou doublons de saisons | Dépassement des quotas et travail dupliqué | Verrou de ligne utilisateur partagé films/jeux, unicité en base par portée, détection du chevauchement de saisons, bail SQL du worker |
| Mauvaise association Jellyfin ou exfiltration d’un secret via un relais | Divulgation d’historique ou de jeton | Association unique résolue côté serveur sur l’identité Kyros (jamais de liste de comptes ni de clé exposée au navigateur), requêtes et lignes bornées au compte connecté, purge de l’ancien historique, URL d’intégration imposée côté déploiement, redirections HTTP refusées pour les requêtes authentifiées |

## Contrôles par frontière

- Navigateur/API : session requise, compte actif, permissions et ownership côté serveur. Le contrat machine `/api/aion/*` utilise le jeton du nœud vérifié à temps constant. Le service de santé `/health` expose seulement l’état de disponibilité. Les réponses d’erreur internes n’exposent ni message de driver ni environnement.
- Next.js/PostgreSQL : Prisma typé et SQL paramétré, transactions pour demandes/historique/décisions, journal des opérations admin. Les refus ou quotas ne se décident jamais dans l’UI seule.
- Next.js/Kyros : PKCE S256, callback exact, secret client obligatoire sur le relais token avec comparaison à temps constant, grant type imposé, signature RS256 et claims sub/exp/iat exigés ; audience vérifiée quand configurée. Une resourceAudience configurée est obligatoire dans le jeton.
- Next.js/services : timeouts, secrets dans les en-têtes serveur, redirections authentifiées refusées. FileBrowser conserve des paramètres non sensibles et reste désactivé. Le suivi Radarr utilise des lectures authentifiées côté serveur.
- Navigateur/rendu : en-têtes nosniff, anti-frame, permissions caméra/micro/localisation désactivées ; restrictions CSP frame-ancestors/base-uri/object-src. Cette CSP partielle n’est pas une CSP complète à nonce.
- Dépendances : correctifs compatibles npm et override Effect 3.22.1 sous Prisma Config. Audit du 28 novembre : 0 vulnérabilité signalée, dépendances de développement comprises.

## Preuves reproductibles

`npm test` couvre les permissions, les quotas, les demandes, les favoris, la protection des mutations JSON et le suivi Radarr et Jellyfin sur PostgreSQL éphémère avec des services simulés.

`npm run test:e2e` : isolation des listes via API HTTP, accès admin refusé, CSRF, compte absent et désactivation, navigation authentifiée et absence de débordement en 390/1284/1440px. Les fixtures temporaires sont supprimées. `npm run build`, `npm run typecheck`, `npm run lint`, `npm audit` complètent ces vérifications.

## Limites conservées

- Pas de certification de sécurité ni d’audit exhaustif du déploiement. Configurer HTTPS et l’origine publique exacte, ainsi que les audiences Kyros selon l’enregistrement du client.
- Les tests de sessions locales ne remplacent pas un essai SSO Kyros complet contre le fournisseur.
- Le quota limite les demandes actives ; il ne remplace pas une limitation générale du trafic au niveau reverse proxy.
- Les notes sont privées par défaut. Seuls les votes publics des comptes actifs entrent dans la moyenne. Les recommandations et leur cache sont propres au compte. La suppression d’une note efface son historique.
- RomM, Sonarr, Radarr, Lidarr, Gotify et l’historique Jellyfin nécessitent les paramètres réels de l’instance pour une recette connectée.
- La rétention des audits, notifications et historiques reste à définir pour l’instance. Le [nettoyage Aion](AION.md) se limite aux journaux autonomes arrivés à échéance.
