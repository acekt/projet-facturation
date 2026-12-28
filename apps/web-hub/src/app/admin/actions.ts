"use server";

import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/lib/auth/dal";

/** Bouton « Actualiser » : les chiffres sont gardés en cache quelques secondes, recharger l'écran ne suffisait pas. */
export async function refreshHubAction(): Promise<void> {
  await requireSuperadmin();
  revalidatePath("/admin", "layout");
}
