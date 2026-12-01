# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Utilisateurs Jellyfin du foyer** : personnes non techniques qui cherchent un film, une saison ou un jeu, vérifient sa présence et déposent une demande. Le mobile doit suffire à ces tâches.
- **Administrateur** : gère les comptes, les droits individuels, les quotas, les décisions et les intégrations. Les rôles administratifs restent gérés par Kyros.

## Product Purpose

Astria est le portail privé de demandes de films, séries, albums et jeux de l’écosystème LUMA. La personne se connecte via Kyros, consulte le catalogue TMDB, les plateformes RomM ou la recherche d’albums, vérifie la présence d’un contenu, le demande ou le garde en favori, puis retrouve son suivi et ses statistiques dans son compte.

Le succès livré est une demande correctement autorisée, persistée et compréhensible, avec une décision administrative explicite. L’envoi vers Sonarr/Radarr est disponible pour les demandes approuvées ; le téléchargement, l’import et la disponibilité ne sont pas synchronisés automatiquement de bout en bout.

## Positioning

Astria réunit les demandes et leur priorité pour le foyer, avec un espace personnel simple et une administration qui rend visibles les règles réellement appliquées. Le catalogue garde une présentation cinématographique ; les formulaires et le suivi privilégient la lisibilité des actions et des états.

## Operating Context

- Next.js 16 App Router, TypeScript strict, Tailwind, PostgreSQL et Prisma 7 ; authentification Kyros SSO v4 uniquement, sans compte local ni réinitialisation locale de mot de passe.
- TMDB fournit les métadonnées des films et séries ; Jellyfin fournit la présence et un instantané de lecture demandé manuellement, l’association du compte se faisant seule à partir de l’identité Kyros. RomM fournit les plateformes et la vérification de présence des jeux. Deezer et iTunes fournissent les albums, sans clé API, avec MusicBrainz en repli de pochette.
- Sonarr/Radarr reçoivent un envoi explicite de demande approuvée ; Lidarr reçoit de même un album approuvé. La recherche à l’envoi est désactivée par défaut ; son activation peut déclencher les recherches et téléchargements gérés par ces services.
- La file automatique des favoris nécessite un processus supervisé `npm run queue:work`, ou un ordonnanceur appelant l’endpoint protégé. Un passage ponctuel et une action admin sont aussi disponibles.
- `README.md` décrit l’exploitation et le périmètre livré ; `DOCS/SECURITY.md` et `DOCS/VERIFICATION.md` décrivent les contrôles, preuves et limites. `DOCS/PROMPT.md` et `DOCS/Techno.md` sont des documents de spécification, pas une preuve de réalisation de toutes les étapes envisagées.

## Capabilities and Constraints

- **Droits** : tout compte actif peut demander films, séries et jeux par défaut. Un refus individuel reste prioritaire. Les permissions d’approbation automatique, d’administration et de quota illimité sont distinctes et résolues côté serveur.
- **Séries** : une demande porte sur une saison ; l’option « toutes les saisons » couvre uniquement les saisons encore non demandées. Une série complète reste en priorité basse, y compris pour un VIP.
- **Ordre** : VIP (200), standard (100), série complète (10), puis ancienneté croissante à priorité égale.
- **Quota partagé** : films, saisons et jeux consomment ensemble 5 places actives pour un compte standard ou 10 pour un VIP par défaut. Une valeur individuelle prime ; `request.unlimited` dispense du quota. Les demandes disponibles ou refusées libèrent une place.
- **Jeux** : choix de plateforme RomM, vérification de présence et demande persistée. Leur traitement reste manuel.
- **Musique** : choix d’un album issu de Deezer et iTunes, vérification de présence dans la bibliothèque musicale Jellyfin et demande persistée. Une demande porte sur l’album entier, consomme une place du quota partagé et reçoit un envoi explicite vers Lidarr.
- **Favoris** : gratuits en quota, demande automatique désactivée par défaut et activable individuellement. Le délai configurable vaut 5 jours par défaut après la plus récente des dates d’ajout, de clôture d’une demande ou de promotion précédente. La charge doit rester sous le seuil configurable de 50 demandes actives ; permissions, compte actif et quota sont revérifiés. Une promotion au maximum par compte et par délai, 5 tentatives par passage, bail SQL de 10 minutes. Le lot de 1000 favoris les plus anciens borne le traitement : au-delà, la priorité VIP globale n’est pas garantie.
- **Compte** : compteurs de demandes par catégorie et statut, suivi des 100 dernières demandes de chaque catégorie, gestion des favoris et synchronisation manuelle des lectures Jellyfin. L’association se résout côté serveur sur l’identité Kyros, sans identifiant à saisir ; le nom Jellyfin n’est qu’un repli explicite si l’association automatique est ambiguë, et l’administrateur peut la corriger. Changer l’association efface l’ancien instantané. Il ne s’agit ni d’un historique exhaustif des séances ni d’une connexion Trakt.
- **Administration** : comptes actifs, VIP, quota individuel, association Jellyfin ; décisions sur les demandes ; politique de quota et délai ; tests, profils qualité et dossiers Sonarr, Radarr et Lidarr vérifiés avant enregistrement ; envoi explicite des seules saisons demandées et des albums approuvés. Un contenu déjà connu de Sonarr/Radarr conserve ses profils et chemins.
- **Notifications** : canal Gotify commun à l’équipe, événements configurables et journal des envois. Les notifications accompagnent la création et les décisions administratives ; aucune synchronisation automatique de téléchargement n’est promise.
- **FileBrowser Quantum** : préparation persistée de la source et des dossiers films/séries ; upload désactivé.
- **Protection** : secrets dans l’environnement serveur, validation des entrées, ownership et autorisations backend, contrôle des comptes actifs et journalisation administrative. Une erreur d’intégration produit un état explicite sans exposer de secret.
- **Limites** : pas de worker complet de sélection de releases/téléchargement, pas de synchronisation automatique Sonarr/Radarr/Lidarr ou de disponibilité. L’administrateur peut marquer une demande disponible. Les états présents dans le schéma ne prouvent pas une orchestration automatisée.
- **Interface** : français, structure i18n présente, responsive desktop/tablette/mobile, barre de navigation unique et accueil de tendances TMDB. La rétention des audits, notifications et instantanés reste à définir pour l’instance ; aucune purge automatique n’est livrée.

## Brand Commitments

- Nom approuvé : **Astria**. Le nom du dossier et les paramètres de connexion existants ne sont pas des libellés de marque à afficher.
- Monde existant **Nuit violette — poste de projection** : fond quasi noir teinté violet, texte clair et secondaire lavande, violet pour l’action, accents d’état existants. Les extensions doivent garder cette continuité.
- Bricolage Grotesque pour les titres et le wordmark ; Geist pour textes et contrôles. Wordmark typographique et monogramme SVG existants, sans nouvel asset de marque requis.
- Interface sobre, moderne et peu bruyante ; contenu réel au premier plan. Les vues de compte et d’administration servent la tâche avec des sections lisibles.

## Evidence on Hand

- Sources livrées : `src/app/`, `src/components/`, `src/modules/`, schéma et migrations Prisma, `README.md`, `DOCS/SECURITY.md` et `DOCS/VERIFICATION.md`.
- Catalogue et métadonnées issus de TMDB, présence Jellyfin/RomM et demandes issues de la base ; ne pas inventer de contenu, disponibilité, témoignage ou historique.
- Captures de revue dans `.impeccable/review/` aux largeurs 390, 1284 et 1440 px : fiche film, saisons, jeux, compte et administration. Les fixtures QA temporaires qui y figurent servent à la vérification et ne sont pas du contenu produit.
- Revue visuelle initiale : en-têtes et titres lisibles, aucun défaut visuel matériel relevé ; détecteur `.impeccable/review-detector.json` vide. La revue finale ciblée sur le correctif Radarr a une disposition `ship` ; elle ne constitue pas une validation globale connectée des intégrations.
- Contrôles reproductibles décrits dans les documents de livraison. Les tests avec intégrations simulées ne remplacent pas une recette connectée aux services réels.

## Product Principles

1. L’utilisateur voit l’action possible, la portée et l’état de sa demande ; les détails d’intégration restent dans l’administration.
2. Nommer ce qui nécessite une action manuelle ou un processus planifié ; aucune promesse de progression automatique sans implémentation.
3. Les règles de priorité, quota et permission sont compréhensibles dans l’interface et imposées côté serveur.
4. Une panne externe donne une information utile et préserve les données déjà valides, notamment les instantanés Jellyfin.
5. Garder le projet typé, compilable et vérifiable, sans mock permanent dans les parcours livrés.
