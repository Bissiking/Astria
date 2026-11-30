"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/**
 * Dépose une demande d'album. Même pipeline que films/séries : POST /api/requests
 * avec mediaType "album", puis rechargement serveur du statut réel.
 */
export function MusicRequestButton({
  albumId,
  label,
  disabledLabel,
}: {
  albumId: number;
  label: string;
  disabledLabel: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function submit() {
    setError(null);
    startTransition(async () => {
      try {
        const response = await fetch("/api/requests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mediaType: "album", tmdbId: albumId }),
        });
        const data = (await response.json().catch(() => null)) as {
          error?: { message?: string };
          request?: { status: string };
        };
        if (!response.ok) {
          const message = data?.error?.message ?? "La demande n'a pas pu être créée.";
          setError(message);
          toast.error(message);
          return;
        }
        toast.success("Demande envoyée", {
          description:
            data.request?.status === "APPROVED"
              ? "Approuvée automatiquement, elle rejoint la file de traitement."
              : "Elle est en attente d'approbation.",
        });
        router.refresh();
      } catch {
        const message = "Le serveur est injoignable, réessayez.";
        setError(message);
        toast.error(message);
      }
    });
  }

  return (
    <div className="flex w-full max-w-md flex-col gap-3">
      <Button size="lg" className="gap-2" disabled={pending} onClick={submit} aria-describedby={error ? "music-request-error" : undefined}>
        {pending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Send aria-hidden="true" className="size-4" />}
        {label}
      </Button>
      {error ? (
        <p id="music-request-error" role="alert" className="text-xs text-failure">
          {error}
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">{disabledLabel}</p>
    </div>
  );
}