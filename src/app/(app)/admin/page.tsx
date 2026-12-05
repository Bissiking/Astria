import Link from "next/link";
import { redirect } from "next/navigation";
import { requireIdentity } from "@/modules/auth/session";
import { resolvePermissions, canFrom } from "@/modules/permissions";
import { QueuePanel } from "./queue-panel";
import { JobsPanel } from "./jobs-panel";
import { UsersPanel } from "./users-panel";
import { NotificationsPanel, QuotasPanel } from "./settings-panels";
import { IntegrationsPanel } from "./integrations-panel";

export const metadata = { title: "Administration" };

export default async function AdminPage({ searchParams }: {
  searchParams: Promise<{ etat?: string; section?: string }>;
}) {
  const identity = await requireIdentity();
  const [permissions, query] = await Promise.all([resolvePermissions(identity), searchParams]);
  const settings = canFrom(permissions, "settings.manage");
  const users = canFrom(permissions, "admin");
  const requests = canFrom(permissions, "requests.manageAll");
  const jobs = settings || users;

  const sections = [
    { id: "demandes", label: "Demandes", href: "/admin", visible: requests },
    { id: "utilisateurs", label: "Utilisateurs", href: "/admin?section=utilisateurs", visible: users },
    { id: "quotas", label: "Quotas et attente", href: "/admin?section=quotas", visible: settings },
    { id: "integrations", label: "Intégrations", href: "/admin?section=integrations", visible: settings },
    { id: "notifications", label: "Notifications", href: "/admin?section=notifications", visible: settings },
    { id: "jobs", label: "Jobs Aion", href: "/admin?section=jobs", visible: jobs },
  ].filter((item) => item.visible);
  const section = sections.find((item) => item.id === query.section) ?? sections[0];
  if (!section) redirect("/forbidden");

  return (
    <div className="portal-shell pb-14 pt-8 lg:pt-10">
      <h1 className="font-display text-[clamp(2.4rem,4vw,3.25rem)] leading-none font-bold tracking-[-0.055em]">Administration</h1>
      <nav aria-label="Sections de l’administration" className="mt-5 flex flex-wrap gap-x-6 border-b border-border sm:mt-6 sm:gap-x-7">
        {sections.map((item) => (
          <Link key={item.id} href={item.href} prefetch={false}
            aria-current={section.id === item.id ? "page" : undefined}
            className="inline-flex min-h-11 items-center border-b-2 border-transparent py-2 text-sm font-medium text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-accent-foreground">
            {item.label}
          </Link>
        ))}
      </nav>
      <div className="mt-6 sm:mt-7">
        {section.id === "demandes" && (
          <div className={jobs ? "portal-columns items-start" : undefined}>
            <QueuePanel filter={query.etat} />
            {jobs && <JobsPanel compact />}
          </div>
        )}
        {section.id === "utilisateurs" && <UsersPanel />}
        {section.id === "quotas" && <QuotasPanel />}
        {section.id === "integrations" && <IntegrationsPanel />}
        {section.id === "notifications" && <NotificationsPanel />}
        {section.id === "jobs" && <JobsPanel />}
      </div>
    </div>
  );
}
