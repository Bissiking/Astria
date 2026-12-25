import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/modules/auth/session";
import { can } from "@/modules/permissions";
import { isVip, requestPolicy } from "@/modules/requests/policy";
import { ChristmasToggle } from "@/components/layout/christmas-toggle";
import { christmasOpen } from "@/lib/christmas";
import { Favorites } from "./favorites";
import { WatchPanel } from "./watch-panel";

export const metadata = { title: "Mon compte" };

function greeting() {
  const hour = Number(new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  return hour < 6 || hour >= 23 ? "Bonne nuit" : hour < 18 ? "Bonjour" : "Bonsoir";
}

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ favoris?: string; type?: string }> }) {
  const [session, query] = await Promise.all([requireSession(), searchParams]);
  const userId = session.user.id;
  const [user, media, games, unlimited, policy] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: userId } }),
    db.request.groupBy({ by: ["status"], where: { userId }, _count: true }),
    db.gameRequest.groupBy({ by: ["status"], where: { userId }, _count: true }),
    can({ subject: session.user.sub, roles: session.user.roles ?? [] }, "request.unlimited"),
    requestPolicy(),
  ]);
  const vip = isVip(user.roles, user.isVip);
  const limit = user.requestLimit ?? (vip ? policy.vipActiveLimit : policy.activeLimit);
  const name = user.name || user.nickname || user.givenName;
  const counts = [...media, ...games];
  const count = (status: string) => counts.reduce((sum, row) => sum + (row.status === status ? row._count : 0), 0);
  const total = counts.reduce((sum, row) => sum + row._count, 0);
  const active = total - count("AVAILABLE") - count("REJECTED");
  const stats = [
    { label: "Disponibles", value: count("AVAILABLE"), color: "var(--state-available)" },
    { label: "En traitement", value: active - count("PENDING") - count("ERROR"), color: "var(--state-beam)" },
    { label: "En attente", value: count("PENDING"), color: "var(--state-pending)" },
    { label: "Refusées", value: count("REJECTED"), color: "var(--state-failure)" },
    { label: "En erreur", value: count("ERROR"), color: "var(--chart-4)" },
  ];
  return <div className="page-shell pb-16">
    <div className="flex flex-wrap items-center justify-between gap-5 border-b border-border pb-7">
      <div className="min-w-0">
        <h1 className="font-display text-3xl font-semibold tracking-tight wrap-anywhere sm:text-5xl">
          {greeting()}{name && <>, <span className={vip ? "vip-name" : "text-accent-foreground"}>{name}</span></>}
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
          <h2>Mon compte</h2>{vip && <span className="font-semibold text-pending">VIP</span>}
          <span className="wrap-anywhere">{user.email}</span>
        </div>
      </div>
      {christmasOpen() && <ChristmasToggle enabled={user.christmasMode} />}
    </div>
    <div className="grid gap-8 pt-7 lg:grid-cols-[1.25fr_1fr] lg:gap-12">
      <div className="min-w-0">
        <section>
          <div className="flex items-center justify-between gap-2">
            <h2 className="portal-section-title">Mes demandes</h2>
            <Link href="/requests" className="portal-link inline-flex items-center">Voir le suivi <ChevronRight size={16} aria-hidden /></Link>
          </div>
          <div className="my-6 flex items-center gap-5 sm:gap-10">
            <div className="relative grid size-28 shrink-0 place-items-center sm:size-40">
              <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" fill="none" strokeWidth="9" aria-hidden>
                <circle cx="50" cy="50" r="44" stroke="var(--border)" />
                {total > 0 && stats.map(({ label, color, value }, i) => <circle key={label} cx="50" cy="50" r="44"
                  stroke={color} pathLength={total} strokeDasharray={`${value} ${total}`}
                  strokeDashoffset={-stats.slice(0, i).reduce((sum, entry) => sum + entry.value, 0)} />)}
              </svg>
              <p className="text-center text-xs text-muted-foreground"><strong className="block text-3xl font-semibold text-foreground">{total}</strong>au total</p>
            </div>
            <dl className="flex-1 space-y-3 text-sm">
              {stats.map(({ label, color, value }) => <div key={label} className="flex justify-between gap-1">
                <dt className="flex items-center gap-2"><span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />{label}</dt>
                <dd className="font-semibold tabular-nums">{value}</dd>
              </div>)}
            </dl>
          </div>
          <p className="text-sm text-muted-foreground">{unlimited ? `${active} en cours · quota illimité` :
            `${active} sur ${limit} places utilisées · ${active >= limit ? "quota atteint" : `${limit - active} place${limit - active > 1 ? "s" : ""} libre${limit - active > 1 ? "s" : ""}`}`}</p>
        </section>
      </div>
      <WatchPanel user={user} />
    </div>
    <Favorites userId={userId} page={Number(query.favoris)} filter={query.type} />
  </div>;
}
