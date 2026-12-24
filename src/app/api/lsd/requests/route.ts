// route.ts — Consultation des demandes par LUMA Service Desk.
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { handle, unauthorized } from "@/lib/api";
import { CLOSED_STATUSES } from "@/modules/requests/policy";

export async function GET(request: Request) {
  return handle(async () => {
    const token = env().ASTRIA_LSD_TOKEN;
    const supplied = Buffer.from(request.headers.get("authorization") ?? "");
    const expected = Buffer.from(`Bearer ${token}`);
    if (token.length < 32 || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      throw unauthorized();
    }

    const params = new URL(request.url).searchParams;
    const page = Number(params.get("page") ?? 1);
    const view = params.get("view") ?? "active";
    if (!Number.isInteger(page) || page < 1 || page > 1000000 || !["active", "closed"].includes(view)) {
      return NextResponse.json({ error: "Page ou vue invalide" }, { status: 400 });
    }

    const size = 25;
    const requests = await db.request.findMany({
      where: {
        mediaType: { in: ["MOVIE", "SERIES"] },
        status: view === "closed" ? { in: [...CLOSED_STATUSES] } : { notIn: [...CLOSED_STATUSES] },
      },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * size,
      take: size + 1,
      select: {
        id: true, title: true, year: true, mediaType: true, requestedSeasons: true,
        status: true, createdAt: true, updatedAt: true, completedAt: true,
      },
    });
    return NextResponse.json({ requests: requests.slice(0, size), hasNext: requests.length > size },
      { headers: { "Cache-Control": "private, no-store" } });
  });
}
