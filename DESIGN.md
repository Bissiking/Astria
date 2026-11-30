---
name: Astria
description: "Nuit violette — poste de projection pour les demandes du foyer."
colors:
  background: "#0b0a12"
  foreground: "#ece9f7"
  card: "#15121f"
  popover: "#171324"
  primary: "#8b5cf6"
  primary-foreground: "#ffffff"
  secondary: "#1e1930"
  secondary-foreground: "#cfc8ea"
  muted: "#1a1627"
  muted-foreground: "#a9a2c6"
  accent: "#221b36"
  accent-foreground: "#c4b5fd"
  border: "rgb(167 139 250 / 0.14)"
  input: "rgb(167 139 250 / 0.18)"
  available: "#2dd4bf"
  pending: "#f59e0b"
  failure: "#fb7185"
typography:
  display:
    fontFamily: "Bricolage Grotesque, Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: 1.02
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Bricolage Grotesque, Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
  title:
    fontFamily: "Bricolage Grotesque, Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    lineHeight: 1.5
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: "1.25rem"
rounded:
  sm: "0.45rem"
  md: "0.6rem"
  lg: "0.75rem"
  xl: "1.05rem"
  2xl: "1.35rem"
  4xl: "1.95rem"
  full: "9999px"
spacing:
  1: "0.25rem"
  2: "0.5rem"
  3: "0.75rem"
  4: "1rem"
  5: "1.25rem"
  6: "1.5rem"
  8: "2rem"
  12: "3rem"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "0 0.625rem"
    height: "2rem"
  button-outline:
    backgroundColor: "color-mix(in oklab, rgb(167 139 250 / 0.18) 30%, transparent)"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    height: "2rem"
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.secondary-foreground}"
    rounded: "{rounded.lg}"
    height: "2rem"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    height: "2rem"
  button-destructive:
    backgroundColor: "color-mix(in oklab, #fb7185 20%, transparent)"
    textColor: "{colors.failure}"
    rounded: "{rounded.lg}"
    height: "2rem"
  button-link:
    textColor: "{colors.primary}"
    height: "2rem"
  input:
    backgroundColor: "color-mix(in oklab, rgb(167 139 250 / 0.18) 30%, transparent)"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    padding: "0.25rem 0.625rem"
    height: "2rem"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.xl}"
    padding: "1rem"
  status-pending:
    backgroundColor: "color-mix(in oklab, #f59e0b 15%, transparent)"
    textColor: "{colors.pending}"
    rounded: "{rounded.full}"
    padding: "0.125rem 0.625rem"
  navigation:
    textColor: "{colors.muted-foreground}"
    rounded: "{rounded.lg}"
    padding: "0.5rem 0.75rem"
---

# Design System: Astria

## Overview

**Creative North Star: "Nuit violette — poste de projection"**

Astria est un écran nocturne où les affiches apportent l’image et où la lumière renseigne l’action et l’état. Le fond violet presque noir, les panneaux ton sur ton et les textes lavande maintiennent une continuité entre catalogue, compte et administration.

Le système existant sert des tâches concrètes : trouver, demander, suivre et configurer. Bricolage Grotesque signe les titres ; Geist porte les explications et contrôles. Les nouvelles surfaces étendent ce monde sans remplacer sa palette, ses polices ou ses composants. Le contrat de mode reste dans le brief de surface.

**Key Characteristics:**
- Fond sombre teinté violet et surfaces discrètes.
- Titres expressifs, contrôles compacts et textes lisibles.
- États nommés accompagnés d’un accent coloré.
- Faisceau de disponibilité sur les affiches et navigation à barre unique.

Extraction : `src/app/globals.css`, `src/app/layout.tsx` et composants `ui`, `layout`, `media`, `home`, `requests`. Les tokens ci-dessus sont normatifs ; les alias CSS de même valeur (`ring`, `destructive`, `state-beam`, textes des cartes) ne constituent pas de nouvelles couleurs. Le sidecar porte les extensions du format. Ses rampes OKLCH sont des aperçus synthétiques pour le panneau, sans ajout de tokens dans l’application ; les rampes des contours montrent la teinte sans alpha. Les captures de `.impeccable/review/` ont été comparées aux sources : titres et header restent lisibles à 390, 1284 et 1440 px. Elles contiennent des fixtures de recette temporaires.

## Colors

Une lumière violette guide l’action sur des neutres nocturnes, tandis que les couleurs d’état restent sémantiques.

### Primary

- **Violet électrique** (`primary`) : boutons principaux, focus, soulignement de navigation active et faisceau d’un contenu absent de la bibliothèque. `ring` et `state-beam` reprennent cette couleur.
- **Blanc d’action** (`primary-foreground`) : texte sur les boutons violets.

### Neutral

- **Nuit violette** (`background`) : sol de l’application et voiles assurant la lecture sur l’image.
- **Blanc lavande** (`foreground`) : titres, contenu principal et état actif.
- **Panneaux nocturnes** (`card`, `popover`, `secondary`, `muted`, `accent`) : couches proches distinguant cartes, menus, champs et survols. `secondary` est une surface neutre teintée, pas un second accent de marque.
- **Lavandes de lecture** (`secondary-foreground`, `muted-foreground`, `accent-foreground`) : texte secondaire, métadonnées et emphase douce. Le texte secondaire courant utilise `muted-foreground`.
- **Traits translucides** (`border`, `input`) : séparation de section et contours des champs ; garder les valeurs CSS avec alpha.

Les états existants utilisent **menthe disponible** (`available`), **ambre d’attente** (`pending`) et **rose d’échec** (`failure`, également `destructive`). Les demandes approuvées ou en cours emploient le violet avec texte lavande clair. Les badges associent fond à 15 %, contour à 30 %, point et libellé : la couleur seule ne porte pas le sens. Les couleurs de graphiques et alias sidebar déclarés dans le CSS ne créent pas une nouvelle palette générale.

**The État lisible Rule.** Conserver le libellé d’état avec sa couleur et ne pas annoncer une disponibilité non vérifiée.

## Typography

**Display Font:** Bricolage Grotesque, puis Geist et les sans-serif système.

**Body Font:** Geist, puis les sans-serif système. Les deux familles sont chargées par `next/font` dans le layout racine. Aucune police de chasse fixe distincte n’est chargée ; le raccourci clavier suit le fallback monospace existant.

Les titres apportent une personnalité compacte ; le texte d’interface demeure régulier et facile à parcourir.

- **Display** : hero en graisse (700), taille mobile (2.25rem), puis (3rem) à `sm` et (3.75rem) à `lg`, interligne (1.02), approche serrée.
- **Headline** : compte, jeux et administration en taille (1.875rem), graisse (700) ; fiches en (1.875rem), puis (2.25rem) à `sm`. Recherche et demandes utilisent (1.5rem), graisse (600).
- **Title** : sections fonctionnelles en (1.25rem), graisse (600) ; carrousels et sous-sections en (1.125rem), jusqu’à (1.25rem) selon la vue.
- **Body** : base (1rem), descriptions compactes en (0.875rem), interligne détendu (1.625) pour les explications longues. Les paragraphes fonctionnels utilisent `max-w-prose` lorsque présent.
- **Label** : contrôles en (0.875rem), graisse (500) ; métadonnées et badges en (0.75rem). Les titres d’affiches acceptent deux lignes et les mots longs peuvent se couper.

**The Titre entier Rule.** Garder les titres lisibles sur mobile et les contrôles séparés du texte ; ne pas imposer une seule ligne aux titres longs.

## Layout

La barre supérieure est unique, sticky, de hauteur minimale (4rem), limitée à (1600px). Avant `lg`, la recherche passe sur une deuxième ligne pleine largeur et la navigation devient un menu latéral ; à partir de `lg`, liens et recherche tiennent dans la rangée, avec une recherche limitée à (28rem). Le panneau mobile mesure (18rem).

Catalogue et fiches utilisent un conteneur maximal de (1600px). Le shell fonctionnel utilise (72rem), avec jeux limités à (48rem). Les marges latérales progressent de (1rem) à (1.5rem), puis (2rem) selon les surfaces. L’espacement suit la base Tailwind de (0.25rem) ; les sections fonctionnelles sont séparées par un trait et (1.75rem) de padding vertical, avec rythme interne de (1.25rem).

Les formulaires se replient en une colonne puis passent à deux ou quatre colonnes selon la section. Les statistiques gardent deux colonnes sur mobile et trois à `sm`. La recherche progresse de deux à trois, cinq puis sept colonnes (`sm`, `lg`, `xl`). Les affiches sont au ratio (2/3), les carrousels se parcourent horizontalement ; une fiche associe affiche et contenu en colonnes dès `sm`.

Seuils Tailwind utilisés : `sm` (40rem), `md` (48rem), `lg` (64rem), `xl` (80rem). Les captures à 390, 1284 et 1440 px confirment les variantes de navigation et le retour à la ligne des sections fonctionnelles.

## Elevation & Depth

La profondeur vient surtout des surfaces ton sur ton, contours translucides et voiles sur les images. Le header utilise un fond à 85 % et un flou d’arrière-plan. Les formulaires et sections restent sobres ; les ombres sont localisées.

### Shadow Vocabulary

- **Lueur du hero** (`0 8px 30px rgb(139 92 246 / 0.35)`) : action principale du hero uniquement.
- **Contour de carte** (`0 0 0 1px rgb(236 233 247 / 0.1)`) : anneau de carte générique.
- **Focus** : contour global violet de (2px), décalage (2px) ; boutons et inputs ajoutent un anneau de (3px) à 50 % et un contour violet. Les affiches de fiche ont une ombre noire et les flèches de carrousel une ombre utilitaire ; conserver ces usages localisés.

Les transitions de navigation durent (200ms), le voile de carte (300ms), l’image d’affiche (500ms, ease-out). L’affiche s’agrandit à (1.04) au survol ; l’action du hero se soulève de (2px). `prefers-reduced-motion` ramène animations et transitions à (0.01ms) et désactive le défilement animé.

## Shapes

Le rayon de base est (0.75rem), avec les dérivations CSS exactes dans le frontmatter. Boutons et champs partagent `lg`, cartes et affiches `xl`, affiches de fiche `2xl`. Recherche, badges d’état et action du hero utilisent une silhouette pilule ; le badge générique emploie `4xl`. Contours généralement de (1px). Le faisceau de disponibilité d’affiche est un trait bas de (3px).

## Components

### Buttons

Compacts, nommés par une action explicite. Standard : hauteur (2rem), padding horizontal (0.625rem), texte moyen (0.875rem) ; tailles existantes `xs`, `sm`, `lg` et icônes conservées. Le violet principal passe à 80 % au survol. Les variantes outline, secondary, ghost, destructive et link existent dans `button.tsx` ; réutiliser ces variantes. Le clic abaisse le bouton de (1px), sauf les déclencheurs de popup. Désactivé : opacité 50 % et interactions bloquées. Le hero garde sa variante locale pilule de hauteur (2.75rem).

### Chips

Badge générique compact (1.25rem de haut), avec variantes de la bibliothèque. Le badge de demande distinct utilise point décoratif, libellé et couleurs d’état ; padding (0.125rem 0.625rem). Un statut n’est pas un bouton.

### Cards / Containers

Carte générique : panneau sombre arrondi `xl`, anneau clair discret, espacement interne (1rem), ou (0.75rem) en petite taille. Les pages fonctionnelles utilisent surtout des sections séparées par des traits. Les cartes média montrent affiche, deux lignes de titre, métadonnées et faisceau d’état ; la présence inconnue garde un trait lavande atténué et un libellé explicite.

### Inputs / Fields

Input de bibliothèque : hauteur (2rem), fond translucide, padding (0.25rem 0.625rem), texte (1rem), puis (0.875rem) à `md`. Les champs fonctionnels `.form-input` utilisent la surface secondaire, padding (0.5rem 0.75rem), texte (0.875rem), largeur pleine et `min-width: 0`. Labels visibles au-dessus, avec écart (0.5rem). Focus violet, erreurs roses et états désactivés existants conservés. Recherche pilule de (2.5rem), icône et raccourci `/` visible dès `sm`.

### Navigation

Texte secondaire au repos, texte principal et soulignement violet d’un pixel pour la page active ; `aria-current="page"` porte l’état. Le menu mobile conserve liens et libellés. Le monogramme SVG existant et le wordmark Astria forment l’identité ; aucune nouvelle illustration de marque n’est nécessaire.

## Do's and Don'ts

### Do:

- **Do** étendre la palette et les composants existants de Nuit violette.
- **Do** accompagner chaque état d’un libellé lisible et conserver le focus visible.
- **Do** laisser les titres et formulaires revenir à la ligne sur mobile.
- **Do** utiliser les images du catalogue et les états réels, avec des replis explicites quand une intégration manque.

### Don't:

- **Don't** remplacer Bricolage Grotesque, Geist ou la palette par une nouvelle identité pendant une extension.
- **Don't** transformer les sections de compte ou d’administration en une accumulation de cartes décoratives.
- **Don't** inventer une disponibilité ou une progression automatique pour habiller un état vide.
- **Don't** ajouter une animation qui contourne la préférence de mouvement réduit.
