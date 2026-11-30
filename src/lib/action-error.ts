import { z } from "zod";
import { HttpError } from "@/lib/api";
import { PermissionError } from "@/modules/permissions";
import type { ActionState } from "@/components/action-form";

export function actionError(error: unknown): ActionState {
  if (error instanceof HttpError || error instanceof PermissionError) return { error: true, message: error.message };
  if (error instanceof z.ZodError) return { error: true, message: "Vérifiez les champs du formulaire." };
  console.error("[action]", error instanceof Error ? error.name : "UnknownError");
  return { error: true, message: "L’opération a échoué. Réessayez." };
}
