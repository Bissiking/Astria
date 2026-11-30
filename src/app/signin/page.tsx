import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { SignInForm } from "@/components/auth/sign-in-form";
import { getIdentity } from "@/modules/auth/session";

export const metadata = {
  title: "Connexion",
};

export default async function SignInPage() {
  if (await getIdentity()) redirect("/");

  const { KYROS_CLIENT_ID, KYROS_CLIENT_SECRET } = env();
  const configured = KYROS_CLIENT_ID.length > 0 && KYROS_CLIENT_SECRET.length > 0;

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-6 py-16">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_50%_-10%,rgb(139_92_246/0.28),transparent_70%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-beam/60 to-transparent"
      />

      <div className="relative flex flex-col items-center gap-10">
        <SignInForm configured={configured} />

        <p className="max-w-xs text-center text-xs leading-relaxed text-muted-foreground/80">
          Astria réunit vos demandes de films, de séries et de jeux.
        </p>
      </div>
    </div>
  );
}
