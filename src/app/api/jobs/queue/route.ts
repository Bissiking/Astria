import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { handle, unauthorized } from "@/lib/api";
import { processFavoriteQueue } from "@/modules/requests/queue";

export const maxDuration = 300;
export async function POST(request: Request) {
  return handle(async () => {
    const secret = env().QUEUE_CRON_SECRET;
    const supplied = Buffer.from(request.headers.get("authorization") ?? "");
    const expected = Buffer.from(`Bearer ${secret}`);
    if (secret.length < 32 || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) throw unauthorized();
    const queue = await processFavoriteQueue();
    return NextResponse.json(queue, { headers: { "Cache-Control": "no-store" } });
  });
}
