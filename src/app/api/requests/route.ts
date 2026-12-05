import { NextResponse } from "next/server";
import { errorResponse, handle, requireApiIdentity } from "@/lib/api";
import { db } from "@/lib/db";
import { createRequest, createRequestSchema } from "@/modules/requests/service";
import { requirePermission } from "@/modules/permissions";
import { assertSameOrigin, readJson } from "@/lib/security";

export async function POST(request: Request) {
  return handle(async () => {
    assertSameOrigin(request);
    const identity = await requireApiIdentity();

    const body = await readJson(request);
    const parsed = createRequestSchema.safeParse(body);
    if (!parsed.success) return errorResponse(parsed.error);

    const result = await createRequest(identity, parsed.data);
    return NextResponse.json({ request: { id: result.request.id, status: result.request.status } }, { status: 201 });
  });
}

/** Liste des demandes de l'utilisateur connecté. */
export async function GET(request: Request) {
  return handle(async () => {
    const identity = await requireApiIdentity();
    const url = new URL(request.url);
    const mine = url.searchParams.get("all") !== "1";

    if (!mine) await requirePermission(identity, "requests.manageAll");

    const user = mine
      ? await db.user.findUnique({ where: { subject: identity.subject }, select: { id: true } })
      : null;

    const requests = await db.request.findMany({
      where: mine ? { userId: user?.id ?? "__missing_user__" } : undefined,
      orderBy: [{ priority: "desc" }, { createdAt: "asc" }, { id: "asc" }],
      take: 100,
      select: { id: true, title: true, mediaType: true, tmdbId: true, status: true, requestedSeasons: true, scopeKey: true, priority: true, createdAt: true, rejectionReason: true },
    });

    return NextResponse.json({ requests });
  });
}
