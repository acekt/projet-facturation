import type { CopilotDraftPrefill } from "@/app/actions/ai-copilot.actions";
import { dispatchCommandNavigation } from "@/lib/command-navigation";
import type { Client } from "@/lib/store";

type PrefillWindow = Window & {
  __facturierCopilotInvoicePrefill?: CopilotDraftPrefill;
  __facturierCopilotQuotePrefill?: CopilotDraftPrefill;
};

/** Ouvre l'éditeur avec ce client déjà choisi, par le même chemin que les brouillons préparés par le Copilot. */
export function startDocumentFor(client: Client, kind: "invoice" | "quote"): void {
  const { id, name, email, phone, address, nif, rccm } = client;
  const prefill: CopilotDraftPrefill = { kind, selectedClient: { id, name, email, phone, address, nif, rccm }, items: [], subject: "" };
  const target = window as PrefillWindow;
  if (kind === "invoice") target.__facturierCopilotInvoicePrefill = prefill;
  else target.__facturierCopilotQuotePrefill = prefill;
  dispatchCommandNavigation(undefined, kind === "invoice" ? "new-invoice" : "new-quote");
}
