"use client";

import { useActionState } from "react";
import { Heart } from "lucide-react";
import { saveFavorite } from "@/app/(app)/account/actions";
import type { Ref } from "@/modules/taste/media";

export function FavoriteButton({ mediaType, tmdbId, saved }: Ref & { saved: boolean }) {
  const [state, action, pending] = useActionState(saveFavorite, { message: "" });
  const label = saved ? "Retirer des favoris" : "Ajouter aux favoris";
  return <form action={action}>
    <input type="hidden" name="mediaType" value={mediaType} />
    <input type="hidden" name="tmdbId" value={tmdbId} />
    <button name="operation" value={saved ? "remove" : "save"} disabled={pending}
      aria-label={label} aria-pressed={saved} title={label}
      className="grid size-11 cursor-pointer place-items-center rounded-full border border-white/20 bg-black/65 hover:text-rose-300 disabled:opacity-50 aria-pressed:text-rose-400">
      <Heart size={20} fill={saved ? "currentColor" : "none"} />
    </button>
    <span role="status" className={state.error ? "block max-w-40 bg-card p-1 text-xs text-failure" : "sr-only"}>{state.message}</span>
  </form>;
}
