import { fr, type Dictionary } from "./messages/fr";

/**
 * Structure i18n : le français est la locale livrée aujourd'hui,
 * l'ajout d'une locale se fait en ajoutant un message dans `dictionaries`
 * et un code dans `locales` — aucun composant ne change.
 */
export const locales = ["fr"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "fr";

const dictionaries: Record<Locale, Dictionary> = { fr };

export function getDictionary(locale: Locale = defaultLocale): Dictionary {
  return dictionaries[locale] ?? dictionaries.fr;
}

/** Interpolation simple : t("media.runtime", { minutes: 120 }) */
export function translate(
  template: string,
  vars: Record<string, string | number> = {},
): string {
  return template.replace(/\{(\w+)\}/g, (match, key) =>
    key in vars ? String(vars[key]) : match,
  );
}

export type { Dictionary };
