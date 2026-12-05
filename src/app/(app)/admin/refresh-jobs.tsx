"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function RefreshJobs({ pending, monitor }: { pending: boolean; monitor: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!pending && !monitor) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, pending ? 5000 : 30_000);
    return () => window.clearInterval(timer);
  }, [pending, monitor, router]);
  return null;
}
