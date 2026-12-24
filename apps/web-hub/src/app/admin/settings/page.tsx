import type { Metadata } from "next";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card";
import { ShieldCheck, Database, Cpu, Globe, CheckCircle2, AlertTriangle } from "lucide-react";
import { Badge } from "@workspace/ui/components/badge";
import { requireSuperadmin } from "@/lib/auth/dal";
import hubPackage from "../../../../package.json";

export const metadata: Metadata = {
  title: "Paramètres Hub & Configuration Plateforme | Facturier Hub",
  description: "Configuration réellement chargée par le serveur du Hub Super Admin.",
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
            ? "font-medium text-amber-600 dark:text-amber-400 flex items-center gap-1 text-right"
            : "font-mono font-medium text-foreground text-[11px] truncate max-w-[260px] text-right"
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 rounded-2xl bg-card border border-border shadow-sm">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Paramètres Hub & Système</h1>
            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-xs font-mono">
              v{hubPackage.version}
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Configuration chargée par le serveur du Hub au démarrage (variables d&apos;environnement).
          </p>
        </div>
        <Badge
          className={
            missing.length === 0
              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 px-3 py-1 text-xs font-medium"
              : "bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 px-3 py-1 text-xs font-medium"
          }
        >
          {missing.length === 0 ? "Configuration complète" : `Configuration incomplète : ${missing.join(", ")}`}
        </Badge>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="bg-card border-border shadow-sm">
          <CardHeader className="pb-4">
            <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" />
              Supabase
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Base Cloud des organisations, des documents synchronisés et de la télémétrie.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-0 text-xs">
            <ConfigRow label="Instance Supabase" value={supabaseUrl || "Non configurée"} ok={supabaseUrl ? undefined : false} />
            <ConfigRow label="Clé publique (anon)" value={hasAnonKey ? "Configurée" : "Absente"} ok={hasAnonKey} />
            <ConfigRow label="Clé de service" value={hasServiceKey ? "Configurée" : "Absente"} ok={hasServiceKey} />
            <ConfigRow label="Isolation des données" value="RLS par organisation (tenant_id)" />
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardHeader className="pb-4">
            <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
              <Globe className="h-4 w-4 text-sky-500" />
              Synchronisation Desktop
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Les postes Desktop envoient et reçoivent leurs données directement auprès de Supabase.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-0 text-xs">
            <ConfigRow label="Mode" value="API Supabase, cycle de 5 minutes" />
            <ConfigRow label="Conflits" value="Dernière écriture gagnante (horodatage serveur)" />
            <ConfigRow label="Numérotation" value="Numéro unique par organisation" />
            <ConfigRow label="Passerelle PowerSync" value={powersyncUrl || "Non configurée"} />
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardHeader className="pb-4">
            <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              Sécurité
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground">Règles appliquées par le Hub.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-0 text-xs">
            <ConfigRow label="Accès Hub" value="Administrateur plateforme + MFA TOTP (AAL2)" />
            <ConfigRow label="Suppression" value="Suppression logique (deletedAt)" />
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardHeader className="pb-4">
            <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
              <Cpu className="h-4 w-4 text-amber-500" />
              Environnement serveur
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground">Valeurs lues à l&apos;exécution.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-0 text-xs">
            <ConfigRow label="Node.js" value={process.version} />
            <ConfigRow label="Mode" value={process.env.NODE_ENV === "production" ? "Production" : "Développement"} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
