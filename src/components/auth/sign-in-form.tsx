"use client";

import { useState, useTransition } from "react";
import { signIn } from "next-auth/react";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LogoMark } from "@/components/layout/logo";
import { getDictionary } from "@/lib/i18n";

const t = getDictionary();

export function SignInForm({ configured }: { configured: boolean }) {
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-6 text-center">
      <LogoMark className="size-14" />
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-bold tracking-tight">{t.auth.signInTitle}</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">{t.auth.signInLead}</p>
      </div>

      <Button
        size="lg"
        className="w-full gap-2"
        disabled={!configured || pending}
        onClick={() => {
          setError(false);
          startTransition(() => signIn("kyros", { callbackUrl: "/" }));
        }}
      >
        {pending ? (
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        ) : (
          <ArrowRight aria-hidden="true" className="size-4" />
        )}
        {pending ? t.auth.signingIn : t.auth.signInAction}
      </Button>

      {!configured ? (
        <p className="rounded-lg border border-pending/30 bg-pending/10 px-3 py-2 text-xs text-pending">
          {t.auth.missingConfig}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-failure">
          {t.auth.error}
        </p>
      ) : null}
    </div>
  );
}
