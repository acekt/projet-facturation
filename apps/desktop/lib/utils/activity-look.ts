import {
  ArrowDownLeft,
  BookOpen,
  DatabaseBackup,
  FilePenLine,
  LogIn,
  LogOut,
  Package,
  ReceiptText,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Undo2,
  UserCog,
  UserRound,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { Tone } from "@workspace/ui/components/icon-tile";

const ENTITIES: Record<string, { icon: LucideIcon; tone: Tone }> = {
  payment: { icon: ArrowDownLeft, tone: "turquoise" },
  invoice: { icon: ReceiptText, tone: "royal" },
  quote: { icon: FilePenLine, tone: "violet" },
  credit_note: { icon: Undo2, tone: "turquoise" },
  creditnote: { icon: Undo2, tone: "turquoise" },
  document: { icon: Send, tone: "violet" },
  ledger: { icon: BookOpen, tone: "royal" },
  ledger_entry: { icon: BookOpen, tone: "royal" },
  stock: { icon: Package, tone: "ambre" },
  stock_movement: { icon: Package, tone: "ambre" },
  service: { icon: Wrench, tone: "ambre" },
  client: { icon: UserRound, tone: "ambre" },
  user: { icon: UserCog, tone: "neutre" },
  settings: { icon: Settings, tone: "neutre" },
  system: { icon: DatabaseBackup, tone: "neutre" },
};

/** Suppression, annulation ou refus : la pastille passe en rouge, l'icône continue de dire de quoi il s'agit. */
const NEGATIVE = /DELETE|CANCEL|FAILED|LOCKED|BLOCKED|BRUTE/i;

/** Icône et couleur d'un événement, les mêmes dans « Dernières actions » et dans le journal d'audit (ADR-0109). */
export function activityLook(entity: string | null | undefined, action: string | null | undefined): { icon: LucideIcon; tone: Tone } {
  const code = String(action ?? "").toUpperCase();
  const known = ENTITIES[String(entity ?? "").toLowerCase()] ?? { icon: ShieldCheck, tone: "neutre" as Tone };
  if (/LOGIN_(FAILED|LOCKED|BLOCKED)|BRUTE/.test(code)) return { icon: ShieldAlert, tone: "corail" };
  if (/LOGIN/.test(code)) return { icon: LogIn, tone: "neutre" };
  if (/LOGOUT/.test(code)) return { icon: LogOut, tone: "neutre" };
  return NEGATIVE.test(code) ? { icon: known.icon, tone: "corail" } : known;
}
