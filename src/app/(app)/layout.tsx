import { requireIdentity } from "@/modules/auth/session";
import { TopBar } from "@/components/layout/top-bar";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireIdentity();

  return (
    <>
      <TopBar />
      <main className="flex-1">{children}</main>
    </>
  );
}
