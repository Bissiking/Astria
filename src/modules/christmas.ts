import { db } from "@/lib/db";
import { christmasEnd, christmasOpen } from "@/lib/christmas";

export async function resetChristmas(now = Date.now()) {
  if (christmasOpen(now)) return 0;
  return (await db.user.updateMany({ where: { christmasMode: true }, data: { christmasMode: false } })).count;
}

export async function scheduleChristmasEnd() {
  const later = (ms: number) => setTimeout(scheduleChristmasEnd, Math.min(ms, 2_000_000_000)).unref();
  const remaining = christmasEnd - Date.now();
  if (remaining > 0) { later(remaining); return; }
  try { await resetChristmas(); }
  catch {
    console.error("[theme] Réinitialisation de Noël différée");
    later(60_000);
  }
}
