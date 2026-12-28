import type { Metadata } from "next";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card";
import { ShieldCheck, Database, Cpu, RefreshCw, CheckCircle2, AlertTriangle, Settings } from "lucide-react";
import { HubPageHeader } from "@/components/admin/page-header";
import { ToneBadge } from "@/components/admin/tone-badge";
import { requireSuperadmin } from "@/lib/auth/dal";
import hubPackage from "../../../../package.json";

export const metadata: Metadata = {
  title: "Paramètres",
  description: "Session et configuration du Hub.",
};

export const instant = false;

/**
 * Audit 24/12 (H2) : la page affichait des valeurs écrites en dur (« Infrastructure Opérationnelle »,
 * « 100 % Active & Étanchéifiée », « 19 tables », « Sync v2.4 », « TLS 1.3 », « v1.0.0-prod ») et, faute de
 * variable d'environnement, les adresses de PRODUCTION. Elle n'affiche plus que la configuration lue par le serveur,
 * et signale explicitement ce qui manque.
 */
function ConfigRow({ label, value, ok }: { label: string; value: string; ok?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-secondary/30 border border-border">
      <span className="text-muted-foreground">{label}</span>
      <span
        className={
          ok === false
            ? "font-medium text-amber-700 dark:text-amber-400 flex items-center gap-1 text-right"
            : "font-mono font-medium text-foreground text-[11px] text-right break-all"
        }
      >
        {ok === false && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
        {ok === true && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 inline mr-1 text-emerald-600" />}
        {value}
      </span>
    </div>
  );
}

export default async function AdminSettingsPage() {
  await requireSuperadmin();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const hasAnonKey = Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const hasServiceKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const powersyncUrl = process.env.POWERSYNC_URL || "";
  const missing = [!supabaseUrl && "URL Supabase", !hasAnonKey && "clé publique", !hasServiceKey && "clé de service"].filter(
    Boolean
  ) as string[];

  return (
    <div className="space-y-6">
      <HubPageHeader
        icon={Settings}
        title="Paramètres"
        badge={<ToneBadge tone="neutral">Version {hubPackage.version}</ToneBadge>}
        description="Configuration lue par le serveur du Hub au démarrage. Elle se change dans les variables d'environnement, pas ici."
      >
        <ToneBadge tone={missing.length === 0 ? "success" : "warning"}>
          {missing.length === 0 ? "Configuration complète" : `Configuration incomplète : ${missing.join(", ")}`}
        </ToneBadge>
      </HubPageHeader>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="gap-4 bg-card border-border shadow-sm">
          <CardHeader>
            <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" />
              Supabase
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Base Cloud des entreprises, de leurs documents synchronisés et de l&apos;activité des postes.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <ConfigRow label="Instance Supabase" value={supabaseUrl || "Non configurée"} ok={supabaseUrl ? undefined : false} />
            <ConfigRow label="Clé publique (anon)" value={hasAnonKey ? "Configurée" : "Absente"} ok={hasAnonKey} />
            <ConfigRow label="Clé de service" value={hasServiceKey ? "Configurée" : "Absente"} ok={hasServiceKey} />
            <ConfigRow label="Isolation des données" value="Chaque entreprise ne lit que les siennes (RLS)" />
          </CardContent>
        </Card>

        <Card className="gap-4 bg-card border-border shadow-sm">
          <CardHeader>
            <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-primary" />
              Synchronisation des postes
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Les postes envoient et reçoivent leurs données directement auprès de Supabase.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <ConfigRow label="Mode" value="API Supabase, cycle de 5 minutes" />
            <ConfigRow label="Conflits" value="La dernière modification l'emporte" />
            <ConfigRow label="Numérotation" value="Numéro unique par entreprise" />
            <ConfigRow label="Passerelle PowerSync" value={powersyncUrl || "Non configurée"} />
          </CardContent>
        </Card>

        <Card className="gap-4 bg-card border-border shadow-sm">
          <CardHeader>
            <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Sécurité
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground">Règles appliquées par le Hub.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <ConfigRow label="Accès Hub" value="Super-administrateur et double facteur" />
            <ConfigRow label="Suppression" value="Documents masqués, jamais effacés" />
          </CardContent>
        </Card>

        <Card className="gap-4 bg-card border-border shadow-sm">
          <CardHeader>
            <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <Cpu className="h-4 w-4 text-primary" />
              Environnement serveur
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground">Valeurs lues à l&apos;exécution.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <ConfigRow label="Node.js" value={process.version} />
            <ConfigRow label="Mode" value={process.env.NODE_ENV === "production" ? "Production" : "Développement"} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
