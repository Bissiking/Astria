// Minuit à Paris, fin de la saison 2026.
export const christmasEnd = Date.parse("2027-01-01T00:00:00+01:00");
export function christmasOpen(now = Date.now()) {
  return now < christmasEnd;
}
