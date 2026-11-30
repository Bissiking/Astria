"use server";
import { revalidatePath } from "next/cache";
import { requireIdentity } from "@/modules/auth/session";
import { createGameRequest, gameSchema } from "@/modules/requests/games";
import { actionError } from "@/lib/action-error";
import type { ActionState } from "@/components/action-form";

export async function requestGame(_previous: ActionState, form: FormData): Promise<ActionState> {
  const identity = await requireIdentity();
  try {
    await createGameRequest(identity, gameSchema.parse(Object.fromEntries(form)));
    revalidatePath("/requests");
    revalidatePath("/account");
    return { message: "Demande de jeu envoyée, en attente d’approbation." };
  } catch (error) { return actionError(error); }
}
