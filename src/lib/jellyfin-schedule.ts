const zone = "Europe/Paris";
const calendar = new Intl.DateTimeFormat("en-GB", {
  timeZone: zone, year: "numeric", month: "numeric", day: "numeric",
  hour: "numeric", minute: "numeric", hourCycle: "h23",
});
const scanDays = new Set([1, 3, 5]);
const scanHour = 6;
const scanMinute = 45;
const availabilityHour = 7;

function parisClock(date: Date) {
  const values = Object.fromEntries(calendar.formatToParts(date).map(({ type, value }) => [type, Number(value)]));
  return new Date(Date.UTC(values.year, values.month - 1, values.day, values.hour, values.minute));
}

function parisInstant(day: Date, hour: number, minute = 0) {
  const local = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour, minute);
  // Les créneaux du matin sont hors de l'heure ambiguë du changement d'heure.
  return new Date(2 * local - parisClock(new Date(local)).getTime());
}

export function nextJellyfinAvailability(importedAt: Date, now: Date): Date {
  const day = parisClock(now);
  for (;;) {
    if (scanDays.has(day.getUTCDay())) {
      const expectedAt = parisInstant(day, availabilityHour);
      if (importedAt <= parisInstant(day, scanHour, scanMinute) && now <= expectedAt) return expectedAt;
    }
    day.setUTCDate(day.getUTCDate() + 1);
  }
}
