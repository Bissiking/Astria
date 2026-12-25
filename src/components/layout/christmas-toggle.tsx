"use client";

import { useActionState } from "react";
import { Snowflake } from "lucide-react";
import { saveChristmasMode } from "@/app/(app)/account/actions";

export function ChristmasToggle({ enabled }: { enabled: boolean }) {
  const [state, action, pending] = useActionState(saveChristmasMode, { message: "" });
  return <form action={action} className="flex flex-wrap items-center gap-2">
    <input type="hidden" name="enabled" value={String(!enabled)} />
    <button type="submit" className="portal-control min-h-11 disabled:opacity-60" disabled={pending}>
      <Snowflake size={16} aria-hidden />
      {enabled ? "Revenir au thème standard" : "Activer le mode Noël"}
    </button>
    <p role="status" className={state.error ? "text-xs text-failure" : "sr-only"}>{state.message}</p>
  </form>;
}
