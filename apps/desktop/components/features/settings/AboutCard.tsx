"use client"

import * as React from "react"
import { SectionCard } from "@/components/features/common/SectionCard"
import { useAppVersion } from "@/lib/app-update"
import { openWebPage } from "@/lib/utils/external-link"

/** Photos du menu, du tableau de bord et de la connexion : leur licence demande l'auteur, la source et les retouches. */
const PHOTOS = [
  { label: "la ville le soir", url: "https://commons.wikimedia.org/wiki/File:Libreville_by_night.jpg" },
  { label: "le front de mer", url: "https://commons.wikimedia.org/wiki/File:Libreville_frond_de_mer.jpg" },
  { label: "le bord de mer", url: "https://commons.wikimedia.org/wiki/File:Libreville_bord_de_mer.jpg" },
]

/** Version, emplacement des données et crédits (ADR-0109). */
export function AboutCard() {
  const version = useAppVersion()
  const [dataPath, setDataPath] = React.useState<string | null>(null)

  React.useEffect(() => {
    window.electron?.getUserDataPath().then(setDataPath).catch(() => {})
  }, [])

  return (
    <SectionCard title="À propos">
      <dl className="divide-y divide-border text-sm">
        <Row label="Version">{version ?? "Visible dans l'application installée"}</Row>
        {dataPath && <Row label="Vos données"><span className="break-all select-text">{dataPath}</span></Row>}
        <Row label="Photos de Libreville">
          Shirmy25, Wikimedia Commons, recadrées et retouchées&nbsp;:{" "}
          {PHOTOS.map(({ label, url }, index) => (
            <React.Fragment key={url}>
              {index > 0 && ", "}
              <WebLink url={url}>{label}</WebLink>
            </React.Fragment>
          ))}
          . Licence <WebLink url="https://creativecommons.org/licenses/by-sa/4.0/deed.fr">CC BY-SA 4.0</WebLink>.
        </Row>
        <Row label="Police de caractères">Figtree, licence SIL Open Font 1.1</Row>
      </dl>
    </SectionCard>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-x-6 gap-y-0.5 py-2.5 @min-[560px]/section:flex-row">
      <dt className="w-[170px] shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 font-medium text-foreground">{children}</dd>
    </div>
  )
}

function WebLink({ url, children }: { url: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={url}
      onClick={() => void openWebPage(url)}
      className="cursor-pointer rounded-xs font-semibold text-primary hover:underline focus-visible:outline-3 focus-visible:outline-ring"
    >
      {children}
    </button>
  )
}
