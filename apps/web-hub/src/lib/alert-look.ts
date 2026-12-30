import { CalendarClock, CloudAlert, Info, MonitorOff, TriangleAlert, type LucideIcon } from "lucide-react";
import type { Tone } from "@workspace/ui/components/icon-tile";
import type { AlertItem } from "@/lib/kpi/alerts";

/** Icône et couleur d'une alerte : les mêmes dans la cloche, sur l'accueil et sur la page des alertes. */
export function alertLook({ metric, measure, severity }: Pick<AlertItem, "metric" | "measure" | "severity">): { icon: LucideIcon; tone: Tone } {
  if (metric === "sync_errors_count") return { icon: CloudAlert, tone: "corail" };
  if (metric === "days_since_last_sync") return { icon: MonitorOff, tone: "ambre" };
  if (metric === "days_before_expiry") return { icon: CalendarClock, tone: measure !== null && measure < 0 ? "corail" : "ambre" };
  if (severity === "critical") return { icon: TriangleAlert, tone: "corail" };
  return severity === "warning" ? { icon: TriangleAlert, tone: "ambre" } : { icon: Info, tone: "royal" };
}
