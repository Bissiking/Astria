// Playback Reporting v19 écrit DateTime.Now sans décalage. Fuseau confirmé pour cette instance.
export const sourceZone = "Europe/Paris";

export function localClock(zone: string) {
  const format = new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
  return (date: Date) => format.format(date);
}
const paris = localClock(sourceZone);

export function parsePlaybackDate(raw: string) {
  const match = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)(?:\.(\d{1,7}))?(Z|[+-]\d\d:\d\d)?$/.exec(raw);
  if (!match) throw new RangeError("Format de lecture inconnu");
  const [, day, time, fraction = "", offset] = match;
  const iso = day + "T" + time + "." + fraction.padEnd(3, "0").slice(0, 3);
  const wall = new Date(iso + "Z");
  if (wall.toISOString() !== iso + "Z") throw new RangeError("Date invalide");
  if (offset) {
    const instant = new Date(iso + offset);
    if (!Number.isFinite(instant.getTime())) throw new RangeError("Décalage invalide");
    return instant;
  }
  // Pour chaque côté du changement d'heure, valider l'aller-retour avec la base IANA.
  const offsets = new Set([-1, 1].map((sign) => {
    const sample = new Date(wall.getTime() + sign * 86400000);
    return Date.parse(paris(sample).replace(" ", "T") + "Z") - Math.floor(sample.getTime() / 1000) * 1000;
  }));
  const candidates = [...offsets].map((ms) => new Date(wall.getTime() - ms))
    .filter((date) => paris(date) === day + " " + time);
  // Une heure répétée ou inexistante ne permet pas de déduire un instant unique.
  return candidates.length === 1 ? candidates[0] : null;
}
