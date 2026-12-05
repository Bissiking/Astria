import Link from "next/link";
import { Ellipsis, ExternalLink, X } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { RequestStatusBadge } from "@/components/requests/status-badge";
import type { RequestStatus } from "@/generated/prisma/client";
import type { MovieProgress } from "@/lib/movie-progress";
import { decideRequest, sendToArr } from "./actions";

export function RequestActions({ id, title, scope, status, movieProgress, kind, href, rejectionReason }: {
  id: string;
  title: string;
  scope: string;
  status: RequestStatus;
  movieProgress?: MovieProgress;
  kind: "media" | "game";
  href: string | null;
  rejectionReason: string | null;
}) {
  const closed = status === "REJECTED" || status === "AVAILABLE";
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="size-9 text-muted-foreground max-md:size-11"
          aria-label={`Actions pour ${title}`}>
          <Ellipsis aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:max-w-md">
        <div className="space-y-2 pr-9">
          <DialogTitle className="break-words font-display text-xl font-semibold">{title}</DialogTitle>
          <DialogDescription>{scope}</DialogDescription>
          <RequestStatusBadge status={status} movieProgress={movieProgress} plain />
        </div>
        <DialogClose asChild>
          <Button type="button" variant="ghost" size="icon" className="absolute top-2 right-2 size-10" aria-label="Fermer">
            <X aria-hidden />
          </Button>
        </DialogClose>
        {href && <Link className="portal-link flex w-fit items-center gap-1.5" href={href}>Voir la fiche <ExternalLink size={14} aria-hidden /></Link>}
        {closed ? <p className="break-words text-muted-foreground">{rejectionReason || "Demande clôturée."}</p> :
          <ActionForm action={decideRequest} submitLabel="Appliquer la décision" className="space-y-4 border-t border-border pt-4">
            <input name="id" value={id} type="hidden" />
            <input name="kind" value={kind} type="hidden" />
            <label className="form-label">Décision
              <select name="status" className="form-input" defaultValue="" required>
                <option value="" disabled>Choisir une décision</option>
                {status === "PENDING" && <option value="APPROVED">Approuver</option>}
                {href === null && <option value="AVAILABLE">Marquer disponible / terminer</option>}
                <option value="REJECTED">Refuser</option>
              </select>
            </label>
            <label className="form-label">Motif du refus
              <textarea name="reason" className="form-input" rows={2} maxLength={500} placeholder="Obligatoire en cas de refus" />
            </label>
          </ActionForm>}
        {kind === "media" && (status === "APPROVED" || status === "ERROR") && (
          <ActionForm action={sendToArr} submitLabel="Envoyer vers Sonarr / Radarr / Lidarr"
            className="border-t border-border pt-3" submitVariant="outline">
            <input type="hidden" name="id" value={id} />
          </ActionForm>
        )}
      </DialogContent>
    </Dialog>
  );
}
