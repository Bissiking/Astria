import Link from "next/link";
import { ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";

export const metadata = {
  title: "Accès refusé",
};

export default function ForbiddenPage() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-24 text-center">
      <ShieldX aria-hidden="true" className="size-9 text-failure" />
      <h1 className="font-display text-2xl font-semibold">Accès refusé</h1>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Votre compte ne dispose pas de la permission nécessaire pour ouvrir cette section.
      </p>
      <Button asChild>
        <Link href="/">Retour à l&apos;accueil</Link>
      </Button>
    </div>
  );
}
