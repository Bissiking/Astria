import type { RequestStatus } from "@/generated/prisma/client";
import { getDictionary } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const KEY: Record<RequestStatus, keyof ReturnType<typeof getDictionary>["status"]> = {
  PENDING: "pendingApproval",
  APPROVED: "approved",
  REJECTED: "refused",
  SEARCHING: "searching",
  RELEASE_SELECTED: "releaseFound",
  DOWNLOADING: "downloading",
  IMPORTING: "importing",
  AVAILABLE: "available",
  PARTIALLY_AVAILABLE: "partial",
  ERROR: "error",
};

const COLOR: Record<RequestStatus, string> = {
  PENDING: "bg-pending/15 text-pending border-pending/30",
  APPROVED: "bg-beam/15 text-accent-foreground border-beam/30",
  REJECTED: "bg-failure/15 text-failure border-failure/30",
  SEARCHING: "bg-beam/15 text-accent-foreground border-beam/30",
  RELEASE_SELECTED: "bg-beam/15 text-accent-foreground border-beam/30",
  DOWNLOADING: "bg-beam/15 text-accent-foreground border-beam/30",
  IMPORTING: "bg-beam/15 text-accent-foreground border-beam/30",
  AVAILABLE: "bg-available/15 text-available border-available/30",
  PARTIALLY_AVAILABLE: "bg-pending/15 text-pending border-pending/30",
  ERROR: "bg-failure/15 text-failure border-failure/30",
};

export function requestStatusLabel(status: RequestStatus): string {
  return getDictionary().status[KEY[status]];
}

export function RequestStatusBadge({ status, className }: { status: RequestStatus; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        COLOR[status],
        className,
      )}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {requestStatusLabel(status)}
    </span>
  );
}
