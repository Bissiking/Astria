"use client";

import { useActionState } from "react";
import { Snowflake } from "lucide-react";
import { saveChristmasMode } from "@/app/(app)/account/actions";

export function ChristmasToggle({ enabled, banner = false }: { enabled: boolean; banner?: boolean }) {
  const [state, action, pending] = useActionState(saveChristmasMode, { message: "" });
  return <form action={action} className="flex flex-wrap items-center gap-2">
    <input type="hidden" name="enabled" value={String(!enabled)} />
    <button type="submit" className="inline-flex min-h-8 items-center gap-1.5 rounded text-xs hover:text-foreground disabled:opacity-60" disabled={pending}>
      {!banner && <Snowflake size={14} aria-hidden />}
      {enabled ? "Revenir au thème standard" : "Activer le mode Noël"}
    </button>
    <p role="status" className={state.error ? "text-xs text-failure" : "sr-only"}>{state.message}</p>
  </form>;
}
