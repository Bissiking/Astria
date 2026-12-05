"use client";

import { useActionState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export type ActionState = { message: string; error?: boolean };
export type FormAction = (previous: ActionState, form: FormData) => Promise<ActionState>;

export function ActionForm({
  action, children, submitLabel = "Enregistrer", className = "space-y-4", submitVariant, submitIcon,
}: {
  action: FormAction;
  children?: ReactNode;
  submitLabel?: string;
  className?: string;
  submitVariant?: ComponentProps<typeof Button>["variant"];
  submitIcon?: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, { message: "" });
  return <form action={formAction} className={className}>
    <fieldset disabled={pending} className="min-w-0 space-y-4">{children}</fieldset>
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" variant={submitVariant} disabled={pending}>{submitIcon}{pending ? "En cours…" : submitLabel}</Button>
      <p role="status" className={state.error ? "text-sm text-failure" : "text-sm text-available"}>{state.message}</p>
    </div>
  </form>;
}
