import { z } from "zod";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

export const policySchema = z.object({
  activeLimit: z.coerce.number().int().min(1).max(100).default(5),
  vipActiveLimit: z.coerce.number().int().min(1).max(100).default(10),
  cooldownDays: z.coerce.number().int().min(0).max(90).default(5),
  maxQueueLoad: z.coerce.number().int().min(1).max(10000).default(50),
});
export type RequestPolicy = z.infer<typeof policySchema>;
export const CLOSED_STATUSES = ["AVAILABLE", "REJECTED"] as const;
export const activeWhere = { status: { notIn: [...CLOSED_STATUSES] } } satisfies Prisma.RequestWhereInput;
/**
 * VIP : rôle Kyros `vip` ou `astria:vip` (les rôles Astria sont namespacés),
 * ou override individuel `User.isVip` posé depuis l'administration.
 */
const VIP_ROLES = new Set(["vip", "astria:vip"]);
export const isVip = (roles: string[], override = false): boolean =>
  override || roles.some((role) => VIP_ROLES.has(role.toLowerCase()));

export async function requestPolicy(): Promise<RequestPolicy> {
  const setting = await db.setting.findUnique({ where: { key: "requests.policy" } });
  const parsed = policySchema.safeParse(setting?.value ?? {});
  return parsed.success ? parsed.data : policySchema.parse({});
}

export async function activeRequestCount(userId: string, tx: Prisma.TransactionClient = db): Promise<number> {
  const [media, games] = await Promise.all([
    tx.request.count({ where: { userId, ...activeWhere } }),
    tx.gameRequest.count({ where: { userId, ...activeWhere } }),
  ]);
  return media + games;
}
