/**
 * Sections du portail réservées au développement.
 *
 * La Musique attend sa bibliothèque Lidarr, les Jeux leur infrastructure RomM :
 * les deux restent servies par `next dev` et coupées en production (404 au proxy,
 * entrée de navigation masquée, liens de demandes rendus sans lien mort).
 * Réactiver une section consiste à la retirer de `DEV_ONLY_SECTIONS`.
 */

/** Sections coupées en production, identifiées par leur segment d'URL. */
export const DEV_ONLY_SECTIONS = ["music", "games"] as const;

export type Section = (typeof DEV_ONLY_SECTIONS)[number];

/** Vrai si la section est servie dans l'environnement courant. */
export function isSectionEnabled(section: Section): boolean {
  return process.env.NODE_ENV === "development" || !DEV_ONLY_SECTIONS.includes(section);
}

/** Vrai si la route correspond à une section (`/music`, `/music/12`, `/games`). */
export function isSectionPath(pathname: string, section: Section): boolean {
  return pathname === `/${section}` || pathname.startsWith(`/${section}/`);
}
