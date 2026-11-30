---
version: 1
slug: "src-app-page-tsx"
primary_target: "src/app/page.tsx"
related_targets: []
---

# Surface : application JellyWish (shell + accueil)

- **Scope** : `src/app` — layout racine, top bar, page d'accueil (`/`), page de connexion (`/signin`). Surface unique pour l'instant : le portail connecté.
- **Mode** : Operate. L'utilisateur vient chercher un contenu et lancer/suivre une demande ; le monde sert la tâche (type, palette, densité, un geste signature) et n'impose ni la navigation ni les contrôles.
- **Audience / job** : utilisateurs Jellyfin du foyer (non techniques) + 1 admin. Job : trouver un film/série, savoir s'il est déjà dispo, demander, suivre.
- **Action principale** : lancer une demande depuis une fiche (et, sur l'accueil, ouvrir le hero tendance).
- **Preuve / contenu** : vraies données TMDB (hero tendance + carrousels), vrais états Jellyfin, aucun contenu inventé.
- **Contraintes** : dark mode par défaut, FR avec structure i18n, permissions serveur, responsive mobile-first, top bar unique, hero tendances en accueil (choix utilisateur).

## Direction contract

**THESIS** : JellyWish est un poste de projection nocturne — un écran quasi noir où la lumière ne sert qu'à dire « où en est mon contenu » et « que faire maintenant ». Ce que je refuse : le template streaming générique (hero plein écran flou + grille de cartes identiques sans état) et le dashboard d'admin déguisé en accueil.

**OWN-WORLD** : sol `#0B0A12`, panneaux `#15121F` teintés violet, bordures 1px `rgba(167,139,250,.14)`, texte `#ECE9F7`, secondaire lavande `#A9A2C6`. Accent violet électrique `#8B5CF6` (action, sélection, faisceau), cyan `#2DD4BF` (disponible/succès), ambre `#F59E0B` (en attente), rouge `#FB7185` (erreur/refus). Type : **Bricolage Grotesque** en display (titres, hero, chiffres), **Geist** en UI/texte. Densité : rangées et grilles serrées, une seule rythmique d'espace, rayon 12–16px, déclaration d'élévation unique (bordure douce, jamais bordure + ombre).

**STORY** : en 3 secondes l'utilisateur sait quoi chercher (recherche visible dans la top bar), voit le contenu tendance du moment, et lit l'état de chaque contenu en couleur (disponible / déjà présent / à demander). Il agit : ouvrir, demander, suivre.

**FIRST VIEWPORT** : top bar fixe sur toute la largeur — wordmark JellyWish à gauche, champ de recherche global au centre, liens Accueil / Mes demandes (+ Admin selon permission) et avatar à droite. Sous elle, hero tendance TMDB : backdrop plein cadre assombri par un voile dégradé depuis le bas, titre display, ligne de métadonnées (année · note · genre · classification), synopsis en mesure courte, bouton « Demander » + état Jellyfin, et la fin du premier carrousel qui apparaît en bas de viewport. En dessous : carrousels Tendances / Films / Séries / Nouveautés en cartes affiche (poster, titre, année, note, pastille d'état).

**FORM** : shell à top bar unique + hero tendance (1re de la liste ordonnée des structures), densité « service de streaming » avec états portés par couleur. Seed : direction épinglée par l'utilisateur (« Nuit violette ») — `concept-seed` non lancé, direction épinglée > roll.

**FINISH** : unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

- **Moment mémorable** : le faisceau violet — l'état du contenu est un trait de lumière coloré qui traverse la carte et le hero (cyan = déjà dispo, violet = à demander), cohérent partout.
- **Décisions non résolues** : présence ou non d'un bandeau « mes demandes en cours » sous le hero (testé en fin de build) ; pagination des carrousels (scroll infini vs « voir tout »).
