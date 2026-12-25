"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { christmasEnd } from "@/lib/christmas";

export function SeasonExpiry() {
  const router = useRouter();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function check() {
      clearTimeout(timer);
      const ms = christmasEnd - Date.now();
      if (ms > 0) timer = setTimeout(check, Math.min(ms, 2_000_000_000));
      else router.refresh();
    }
    check();
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router]);
  return null;
}
