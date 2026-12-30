import type { Metadata } from "next";
import { Check, CircleAlert } from "lucide-react";
import { DetailsRows } from "@workspace/ui/components/details";
import { PageHeader } from "@workspace/ui/components/page-header";
import { SectionCard } from "@workspace/ui/components/section-card";
import { StatusPill } from "@workspace/ui/components/status-badge";
import { listInWords } from "@workspace/ui/lib/french";
import { HubPage } from "@/components/admin/hub-page";
import { requireSuperadmin } from "@/lib/auth/dal";
import hubPackage from "../../../../package.json";

export const metadata: Metadata = {
  title: "Paramètres",
  description: "Configuration du Hub, lue par le serveur.",
};

export const instant = false;

/** Valeur technique : elle se compare lettre à lettre avec celle de l'hébergeur. */
const Code = ({ children }: { children: string }) => <span className="font-code text-[13px] font-normal break-all">{children}</span>;

const Configured = ({ ok }: { ok: boolean }) =>
  ok ? <StatusPill tone="turquoise" icon={Check}>Configurée</StatusPill> : <StatusPill tone="ambre" icon={CircleAlert}>Absente</StatusPill>;

const linkClassName = "rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-ring";
const PHOTOS = [
  { label: "matin", href: "https://commons.wikimedia.org/wiki/File:Libreville_bord_de_mer.jpg" },
  { label: "journée", href: "https://commons.wikimedia.org/wiki/File:Libreville_frond_de_mer.jpg" },
  { label: "soir", href: "https://commons.wikimedia.org/wiki/File:Libreville_by_night.jpg" },
];

/**
 * Audit 24/12 (H2) : la page affichait des valeurs écrites en dur (« Infrastructure Opérationnelle », « 19 tables »,
 * « Sync v2.4 ») et, faute de variable d'environnement, les adresses de PRODUCTION. Elle n'affiche plus que la configuration
 * lue par le serveur, et signale ce qui manque.
 */
export default async function AdminSettingsPage() {
  await requireSuperadmin();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const hasAnonKey = Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const hasServiceKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const powersyncUrl = process.env.POWERSYNC_URL || "";
  const missing = [!supabaseUrl && "l'adresse Supabase", !hasAnonKey && "la clé publique", !hasServiceKey && "la clé de service"].filter(Boolean) as string[];

  return (
    <HubPage>
      <PageHeader
        illustration="bouclier"
        title="Paramètres"
        badge={<StatusPill tone="neutre">{`Version ${hubPackage.version}`}</StatusPill>}
        description={
          missing.length === 0
            ? "La configuration du serveur est complète. Elle se change chez l'hébergeur, dans les variables d'environnement."
            : `Il manque ${listInWords(missing)}. Ajoutez ${missing.length > 1 ? "ces valeurs" : "cette valeur"} chez l'hébergeur, dans les variables d'environnement, puis redémarrez le Hub.`
        }
      />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <SectionCard title="Base Cloud" hint="Les entreprises, leurs documents synchronisés et l'activité de leurs postes.">
          <DetailsRows
            rows={[
              ["Adresse Supabase", supabaseUrl ? <Code key="url">{supabaseUrl}</Code> : <Configured key="url" ok={false} />],
              ["Clé publique", <Configured key="anon" ok={hasAnonKey} />],
              ["Clé de service", <Configured key="service" ok={hasServiceKey} />],
              ["Isolation", "Chaque entreprise ne lit que ses données"],
            ]}
          />
        </SectionCard>
        <SectionCard title="Synchronisation des postes" hint="Les postes échangent leurs données directement avec la base Cloud.">
          <DetailsRows
            rows={[
              ["Rythme", "Toutes les 5 minutes"],
              ["En cas de conflit", "La dernière modification l'emporte"],
              ["Numéros de documents", "Uniques par entreprise"],
              ["Passerelle PowerSync", powersyncUrl ? <Code key="powersync">{powersyncUrl}</Code> : "Non configurée"],
            ]}
          />
        </SectionCard>
        <SectionCard title="Sécurité" hint="Règles appliquées par le Hub.">
          <DetailsRows
            rows={[
              ["Accès au Hub", "Super-administrateur, avec double authentification"],
              ["Documents des entreprises", "Fermés, sauf accès support de courte durée"],
              ["Suppression", "Un document est masqué, jamais effacé"],
            ]}
          />
        </SectionCard>
        <SectionCard title="Serveur" hint="Valeurs lues à l'exécution.">
          <DetailsRows
            rows={[
              ["Node.js", <Code key="node">{process.version}</Code>],
              ["Mode", process.env.NODE_ENV === "production" ? "Production" : "Développement"],
            ]}
          />
        </SectionCard>
      </div>
      <p className="px-1 text-sm text-pretty text-muted-foreground">
        {"Photos de Libreville ("}
        {PHOTOS.map(({ label, href }, index) => (
          <span key={label}>
            {index > 0 && ", "}
            <a href={href} target="_blank" rel="noreferrer" className={linkClassName}>{label}</a>
          </span>
        ))}
        {")\u00a0: Shirmy25, Wikimedia Commons, "}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.fr" target="_blank" rel="noreferrer" className={linkClassName}>CC BY-SA 4.0</a>
        {", retouchées."}
      </p>
    </HubPage>
  );
}
