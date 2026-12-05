import type { RequestStatus } from "@/generated/prisma/client";
import { Bell, Check, CircleAlert, Clock3, Download } from "lucide-react";
import { getDictionary } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { movieProgressLabel, type MovieProgress } from "@/lib/movie-progress";

const KEY: Record<RequestStatus, keyof ReturnType<typeof getDictionary>["status"]> = {
  PENDING: "pendingApproval", APPROVED: "approved", REJECTED: "refused", SEARCHING: "searching",
  RELEASE_SELECTED: "releaseFound", DOWNLOADING: "downloading", IMPORTING: "importing",
  AVAILABLE: "available", PARTIALLY_AVAILABLE: "partial", ERROR: "error",
};

export function requestStatusLabel(status: RequestStatus): string {
  return getDictionary().status[KEY[status]];
}

export function RequestStatusBadge({ status, movieProgress, className, plain = false }: {
  status: RequestStatus; movieProgress?: MovieProgress; className?: string; plain?: boolean;
}) {
  const Available = status === "AVAILABLE" || status === "PARTIALLY_AVAILABLE";
  const failed = status === "REJECTED" || status === "ERROR";
  const progress = !Available && !failed && status !== "PENDING" ? movieProgress : undefined;
  const Icon = Available ? Check : failed ? CircleAlert : progress?.kind === "downloading" ? Download : progress ? Clock3 : Bell;
  return <span className={cn(
    "inline-flex w-fit items-center gap-1.5 text-xs font-medium",
    Available ? "text-available" : failed ? "text-failure" : "text-pending",
    !plain && "rounded-lg border border-current/25 bg-current/5 px-2.5 py-1",
    className,
  )}>
    <Icon aria-hidden className="size-3.5 shrink-0" />
    {progress ? movieProgressLabel(progress) : requestStatusLabel(status)}
  </span>;
}
