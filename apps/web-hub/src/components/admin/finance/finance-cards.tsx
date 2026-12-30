import Link from "next/link";
import { CreditCard } from "lucide-react";
import { IconBubble } from "@workspace/ui/components/icon-tile";
import { Meter } from "@workspace/ui/components/meter";
import { CardEmpty, SectionCard, cardLinkClassName } from "@workspace/ui/components/section-card";
import { formatFcfa, formatNumber, formatPercent, plural } from "@/lib/format";
import type { PaymentMethodBreakdown } from "@/lib/kpi/financeQueries";

/** Façons de payer, de la plus utilisée à la moins utilisée. */
export function PaymentMethodsCard({ methods }: { methods: PaymentMethodBreakdown[] }) {
  return (
    <SectionCard title="Modes de règlement" hint="Tous les règlements enregistrés par les entreprises.">
      {methods.length === 0 ? (
        <CardEmpty icon={<IconBubble icon={CreditCard} tone="turquoise" />}>Aucun règlement enregistré pour le moment.</CardEmpty>
      ) : (
        <ul className="space-y-4 pt-1.5">
          {methods.map((m) => (
            <li key={m.method}>
              <p className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate font-semibold" title={m.label}>{m.label}</span>
                <span className="shrink-0 font-bold tabular-nums">{formatPercent(m.percentage)}</span>
              </p>
              <Meter share={m.percentage} tone="turquoise" className="my-1.5 h-2" />
              <p className="text-[13.5px] text-muted-foreground tabular-nums">{`${formatFcfa(m.totalXaf)}, ${plural(m.count, "règlement")}`}</p>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

/** L'argent de Facturier, à part de celui des entreprises : les deux se confondaient dans la même rangée de chiffres. */
export function FacturierRevenueCard({ mrrXaf }: { mrrXaf: number }) {
  return (
    <SectionCard title="Vos abonnements" action={<Link href="/admin/licences" className={cardLinkClassName}>Formules</Link>}>
      <p className="text-[1.6875rem] leading-tight font-bold tracking-[-0.03em] whitespace-nowrap proportional-nums">
        {formatNumber(mrrXaf)}
        <span className="ml-[.28em] text-[14.5px] font-medium tracking-normal text-muted-foreground">FCFA par mois</span>
      </p>
      <p className="pt-1 text-sm text-pretty text-muted-foreground">Ce que Facturier facture aux entreprises clientes. Les essais ne comptent pas, une formule annuelle compte pour un douzième.</p>
    </SectionCard>
  );
}
