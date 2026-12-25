import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";

const label = "Demande en cours";

export function PendingMovieButton() {
  return <Button disabled variant="outline" size="lg" className="min-h-11 border-pending/35 bg-pending/10 px-4 text-pending disabled:opacity-100">
    <Bell aria-hidden />{label}
  </Button>;
}

export function PendingMoviePoster() {
  return <span className="absolute inset-x-1 top-1 rounded bg-black/85 px-1 py-1 text-center text-xs font-semibold leading-tight text-white">
    {label}
  </span>;
}
