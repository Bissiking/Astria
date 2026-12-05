import type { Prisma } from "@/generated/prisma/client";

export async function lockLibraryRead(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock_shared(726418, 0)`;
}

export async function lockLibraryPublication(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(726418, 0)`;
}

export async function lockMediaScope(tx: Prisma.TransactionClient, key: string) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(726419, hashtext(${key}))`;
}
