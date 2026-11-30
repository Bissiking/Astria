import { APP_NAME } from "@/lib/brand";

export const fr = {
  brand: {
    name: APP_NAME,
    tagline: "Le portail de vos demandes",
  },
  nav: {
    home: "Accueil",
    search: "Rechercher",
    requests: "Mes demandes",
    admin: "Administration",
    profile: "Mon compte",
    signOut: "Se déconnecter",
    signIn: "Se connecter",
    menu: "Menu",
    openMenu: "Ouvrir le menu",
    closeMenu: "Fermer le menu",
  },
  search: {
    placeholder: "Rechercher un film ou une série…",
    label: "Recherche globale",
    empty: "Aucun résultat pour « {query} »",
    hint: "Tapez au moins 2 caractères",
  },
  home: {
    heroFallbackTitle: "Films et séries du moment",
    sections: {
      trending: "Tendances de la semaine",
      movies: "Films populaires",
      series: "Séries populaires",
      upcoming: "Prochaines sorties",
      fresh: "Nouveautés",
    },
    seeAll: "Tout voir",
    empty: "TMDB n'est pas configuré : renseignez TMDB_API_KEY pour afficher le catalogue.",
  },
  media: {
    request: "Demander",
    details: "Voir la fiche",
    vote: "{count} votes",
    runtime: "{minutes} min",
    seasons: "{count} saison",
    seasonsPlural: "{count} saisons",
    episodes: "{count} épisode",
    nextEpisode: "Prochain épisode le {date}",
  },
  status: {
    unknown: "Non vérifié",
    available: "Disponible",
    partial: "Partiellement disponible",
    requested: "Demandé",
    pendingApproval: "En attente d'approbation",
    approved: "Approuvé",
    searching: "Recherche en cours",
    releaseFound: "Release sélectionnée",
    downloading: "Téléchargement",
    importing: "Import en cours",
    refused: "Refusé",
    error: "Erreur",
    notConfigured: "Jellyfin non configuré",
  },
  auth: {
    signInTitle: `Entrer dans ${APP_NAME}`,
    signInLead: "Connectez-vous avec votre compte Kyros pour rechercher, demander et suivre vos contenus.",
    signInAction: "Continuer avec Kyros",
    signingIn: "Redirection vers Kyros…",
    error: "La connexion a échoué. Réessayez dans un instant.",
    missingConfig: "L'authentification Kyros n'est pas configurée sur ce serveur.",
  },
  errors: {
    generic: "Une erreur est survenue.",
    retry: "Réessayer",
  },
} as const;

export type Dictionary = typeof fr;
