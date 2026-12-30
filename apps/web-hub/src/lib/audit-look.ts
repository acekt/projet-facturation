import { BadgeCheck, Ban, CalendarCheck, CircleCheck, FolderLock, NotebookPen, type LucideIcon } from "lucide-react";
import type { Tone } from "@workspace/ui/components/icon-tile";
import { auditAction, type AuditCategory } from "@/lib/labels";

/** Icône et couleur d'une famille d'actions : les mêmes sur la fiche d'une entreprise et dans le journal d'audit. */
export const AUDIT_CATEGORY_LOOK: Record<AuditCategory, { icon: LucideIcon; tone: Tone }> = {
  support: { icon: FolderLock, tone: "ambre" },
  status: { icon: Ban, tone: "corail" },
  licence: { icon: CalendarCheck, tone: "turquoise" },
  plan: { icon: BadgeCheck, tone: "violet" },
  other: { icon: NotebookPen, tone: "neutre" },
};

/** Une réactivation est une bonne nouvelle : elle ne porte pas la couleur de la suspension. */
export function auditLook(action: string | null | undefined): { icon: LucideIcon; tone: Tone } {
  if (/reactivate/i.test(action ?? "")) return { icon: CircleCheck, tone: "turquoise" };
  return AUDIT_CATEGORY_LOOK[auditAction(action).category];
}
