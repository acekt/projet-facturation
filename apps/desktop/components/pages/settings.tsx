"use client"

import * as React from "react"
import { Building2, CircleArrowUp, Hash, Landmark, Lock, Palette, ShieldCheck } from "lucide-react"
import { toast } from "sonner"
import { useShallow } from "zustand/react/shallow"
import { Tabs, TabsContent } from "@workspace/ui/components/tabs"
import { getNextDocumentNumbers, updateSettings } from "@/app/actions/settings.actions"
import { getUsers } from "@/app/actions/user.actions"
import { DetailsNote } from "@/components/features/common/DetailsDialog"
import { focusFirstInvalid } from "@/components/features/common/FieldRow"
import { PageHeader } from "@/components/features/common/PageHeader"
import { PageLoading } from "@/components/features/common/PageLoading"
import { UnsavedChangesDialog } from "@/components/features/common/UnsavedChangesDialog"
import { AboutCard } from "@/components/features/settings/AboutCard"
import { BackupsCard } from "@/components/features/settings/BackupsCard"
import { BankSettingsTab } from "@/components/features/settings/BankSettingsTab"
import { BillingSettingsTab } from "@/components/features/settings/BillingSettingsTab"
import { CloudSyncSettingsCard } from "@/components/features/settings/CloudSyncSettingsCard"
import { CompanySettingsTab } from "@/components/features/settings/CompanySettingsTab"
import { DocumentModelTab } from "@/components/features/settings/DocumentModelTab"
import { previewDocumentNumbers, type NextNumbers } from "@/components/features/settings/NumberingPreview"
import { ProtectionPanel } from "@/components/features/settings/ProtectionPanel"
import { SampleDocument } from "@/components/features/settings/SampleDocument"
import { SaveBar } from "@/components/features/settings/SaveBar"
import { SecuritySettingsTab } from "@/components/features/settings/SecuritySettingsTab"
import { SettingsNav, type SettingsNavItem } from "@/components/features/settings/SettingsNav"
import { SyncIssuesCard } from "@/components/features/settings/SyncIssuesCard"
import { UpdateManager } from "@/components/features/settings/UpdateManager"
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts"
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard"
import { useAppUpdate, useAppVersion } from "@/lib/app-update"
import { useCommandFilter } from "@/lib/command-navigation"
import { useBackups } from "@/lib/hooks/useBackups"
import { useCloudState } from "@/lib/hooks/useCloudState"
import { Permissions } from "@/lib/permissions"
import { useStore, type Settings } from "@/lib/store"
import { describeActionError } from "@/lib/utils/action-error"
import { chosenColor, documentLookLabel, documentModel } from "@/lib/utils/document-model"
import { describeProtection, protectionHeadline } from "@/lib/utils/protection"
import { isUserActive } from "@/lib/utils/user-activity"

const SECTIONS = ["company", "model", "billing", "bank", "security", "system"] as const
type SettingsSection = (typeof SECTIONS)[number]
const isSection = (value: string): value is SettingsSection => (SECTIONS as readonly string[]).includes(value)

/** Rubrique où se corrige chaque réglage : sert au point rouge et à l'ouverture de la rubrique en erreur. */
const SECTION_FIELDS: ReadonlyArray<readonly [SettingsSection, ReadonlyArray<keyof Settings>]> = [
  ["company", ["companyName", "legalForm", "email", "phone", "nif", "rccm", "address", "logo"]],
  ["model", ["documentModel", "documentColor"]],
  ["billing", ["tvaRate", "cssRate", "tpsRate", "companyCode", "quotePrefix", "invoicePrefix", "mentionsLegales"]],
  ["bank", ["bankName", "bankAgency", "accountNumber", "swiftCode", "iban"]],
  ["security", ["sessionTimeout"]],
]

function toFormData(settings: Settings): Settings {
  return {
    ...settings,
    tvaRate: settings.tvaRate ?? 18,
    cssRate: settings.cssRate ?? 1,
    tpsRate: settings.tpsRate ?? 9.5,
    sessionTimeout: settings.sessionTimeout ?? 60,
    smtpHost: settings.smtpHost ?? "",
    smtpPort: settings.smtpPort ?? 587,
    smtpUser: settings.smtpUser ?? "",
    // SEC-06 (ADR-0098) : le mot de passe SMTP n'est jamais renvoyé ; champ vide = conserver l'existant.
    smtpPass: "",
    smtpSecure: Boolean(settings.smtpSecure),
  }
}

/** Un champ vidé et un champ jamais rempli (`null`) sont la même chose pour l'utilisateur ; un modèle jamais choisi est « Classique ». */
function shownValue(data: Settings, key: keyof Settings): unknown {
  if (key === "documentModel") return documentModel(data.documentModel).id
  if (key === "documentColor") return chosenColor(data.documentColor)
  return data[key] ?? ""
}

const changedFields = (data: Settings, baseline: Settings) =>
  (Object.keys(data) as Array<keyof Settings>).filter((key) => shownValue(data, key) !== shownValue(baseline, key))

/** Rubrique qui défile ; la marge négative laisse la place aux ombres des cartes. */
const sectionClassName =
  "@container/section -mx-5 min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 pt-1 pb-8 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring"

export function SettingsPage() {
  const { settings, setSettings, user, isDataLoaded } = useStore(
    useShallow((state) => ({
      settings: state.settings,
      setSettings: state.setSettings,
      user: state.user,
      isDataLoaded: state.isDataLoaded,
    }))
  )
  const isAdmin = Permissions.manageCompanySettings(user?.role)

  // `baseline` : derniers réglages enregistrés. Quand ils changent ailleurs (synchronisation), seuls les champs que
  // l'utilisateur n'a pas touchés sont mis à jour ; avant, toute la saisie en cours était effacée.
  const [form, setForm] = React.useState(() => ({ data: toFormData(settings), baseline: toFormData(settings) }))
  const formData = form.data
  const setFormData = React.useCallback<React.Dispatch<React.SetStateAction<Settings>>>((action) => {
    setForm((prev) => ({ ...prev, data: typeof action === "function" ? action(prev.data) : action }))
  }, [])
  const [section, setSection] = React.useState<SettingsSection>("company")
  const [errors, setErrors] = React.useState<Record<string, string[]>>({})
  const [isSaving, setIsSaving] = React.useState(false)
  const contentRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    const next = toFormData(settings)
    setForm((prev) => {
      const kept = Object.fromEntries(changedFields(prev.data, prev.baseline).map((key) => [key, prev.data[key]]))
      return { data: { ...next, ...kept }, baseline: next }
    })
  }, [settings])

  // Ouverture d'une rubrique depuis un autre écran : « Synchronisation et sauvegardes » dans la bulle des données.
  useCommandFilter("settings", {
    setSearchQuery: () => {},
    setStatusFilter: (target) => isSection(target) && setSection(target),
  })

  const nextNumbers = useNextNumbers(settings)
  const protection = useProtection(user?.role, formData.sessionTimeout ?? 60)

  const isDirty = isAdmin && changedFields(form.data, form.baseline).length > 0
  const unsavedGuard = useUnsavedChangesGuard({ isDirty })

  /** La barre disparaît avec le bouton cliqué : la rubrique reprend le focus, sinon le clavier repartait du haut de la page. */
  const keepFocus = () =>
    window.setTimeout(() => {
      if (document.activeElement === document.body) contentRef.current?.querySelector<HTMLElement>("[role=tabpanel][data-state=active]")?.focus()
    })

  const handleSave = async () => {
    if (!isAdmin || isSaving) return
    const failure = "Les paramètres n'ont pas pu être enregistrés."
    setIsSaving(true)
    try {
      // Exclure les champs non reconnus par le schéma Zod (ex: 'id')
      const { id: _id, ...payload } = formData as typeof formData & { id?: number }
      const response = await updateSettings(payload)

      if (!response.success) {
        const details = response.details as unknown
        if (details && typeof details === "object") {
          const fieldErrors = details as Record<string, string[]>
          setErrors(fieldErrors)
          const target = SECTION_FIELDS.find(([, fields]) => fields.some((field) => fieldErrors[field]?.length > 0))?.[0]
          if (target) {
            // L'erreur se lit sous le champ : un message en bas à droite recouvrirait « Annuler » et « Enregistrer ».
            setSection(target)
            focusFirstInvalid(contentRef.current)
            return
          }
        }
        toast.error(describeActionError(response, failure))
        return
      }

      const saved = { ...useStore.getState().settings, ...response.data } as Settings
      setForm({ data: toFormData(saved), baseline: toFormData(saved) })
      setSettings(saved)
      setErrors({})
      toast.success("Paramètres enregistrés.")
      keepFocus()
    } catch {
      toast.error(failure)
    } finally {
      setIsSaving(false)
    }
  }

  const handleCancel = () => {
    setForm((prev) => ({ ...prev, data: prev.baseline }))
    setErrors({})
    keepFocus()
  }

  useKeyboardShortcuts({ onSave: handleSave, enabled: isAdmin })

  const items = useNavItems({ formData, errors, nextNumbers, protection })

  if (!isDataLoaded) return <PageLoading label="Chargement des paramètres…" />

  const tabProps = { formData, setFormData, errors, setErrors, isAdmin }
  const readOnlyNote = !isAdmin && <DetailsNote icon={Lock}>Lecture seule&nbsp;: seul un administrateur peut modifier ces réglages.</DetailsNote>
  const withSample = (children: React.ReactNode) => (
    <div className="flex items-start gap-5">
      <div className="min-w-0 flex-1 space-y-5">
        {readOnlyNote}
        {children}
      </div>
      <SampleDocument
        settings={formData}
        nextNumbers={nextNumbers}
        className="sticky top-0 hidden w-[264px] shrink-0 [--feuille:.28] @min-[660px]/section:flex @min-[800px]/section:w-[348px] @min-[800px]/section:[--feuille:.385]"
      />
    </div>
  )

  return (
    <div className="@container/reglages flex min-h-0 flex-1 flex-col gap-5">
      <PageHeader title="Paramètres" description="Ce poste et votre entreprise, au même endroit." />
      <Tabs
        value={section}
        onValueChange={(next) => isSection(next) && setSection(next)}
        orientation="vertical"
        className="min-h-0 flex-1 gap-5 @min-[900px]/reglages:flex-row @min-[900px]/reglages:gap-[26px]"
      >
        <SettingsNav items={items} />
        {/* Jusqu'au bas de la fenêtre : sans la marge négative, les cartes seraient coupées net au-dessus du bord. */}
        <div ref={contentRef} className="-mb-6 flex min-h-0 min-w-0 flex-1 flex-col">
          <TabsContent value="company" className={sectionClassName}>{withSample(<CompanySettingsTab {...tabProps} />)}</TabsContent>
          <TabsContent value="model" className={sectionClassName}>{withSample(<DocumentModelTab {...tabProps} />)}</TabsContent>
          <TabsContent value="billing" className={sectionClassName}>{withSample(<BillingSettingsTab {...tabProps} nextNumbers={nextNumbers} />)}</TabsContent>
          <TabsContent value="bank" className={sectionClassName}>{withSample(<BankSettingsTab {...tabProps} />)}</TabsContent>

          <TabsContent value="security" className={sectionClassName}>
            {readOnlyNote}
            <ProtectionPanel points={protection.points} checkedAt={protection.checkedAt} />
            <div className="flex flex-wrap items-stretch gap-5">
              <div className="flex min-w-0 flex-[1_1_330px] flex-col gap-5">
                <CloudSyncSettingsCard isAdmin={isAdmin} state={protection.cloud} onChanged={protection.refreshCloud} />
                <SecuritySettingsTab {...tabProps} />
              </div>
              {protection.canRestore && <BackupsCard state={protection.backups} className="flex-[1_1_310px]" />}
            </div>
            {protection.canSeeIssues && <SyncIssuesCard onChanged={protection.refreshCloud} />}
          </TabsContent>

          <TabsContent value="system" className={sectionClassName}>
            <UpdateManager />
            <AboutCard />
          </TabsContent>

          {isDirty && <SaveBar isSaving={isSaving} onSave={() => void handleSave()} onCancel={handleCancel} />}
        </div>
      </Tabs>
      <UnsavedChangesDialog {...unsavedGuard} subject="vos paramètres" />
    </div>
  )
}

/** Prochains numéros réels, relus après chaque enregistrement. */
function useNextNumbers(settings: Settings): NextNumbers | null {
  const [numbers, setNumbers] = React.useState<NextNumbers | null>(null)
  React.useEffect(() => {
    let current = true
    getNextDocumentNumbers()
      .then((res) => {
        if (current) setNumbers(res.success ? res.data : null)
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [settings])
  return numbers
}

/** Ce qui protège les données : sauvegardes, Cloud, délai de session et comptes, selon les droits de la personne. */
function useProtection(role: string | undefined, sessionTimeout: number) {
  const canRestore = Permissions.restoreBackup(role)
  const canSeeIssues = Permissions.manageSyncIssues(role)
  const canManageUsers = Permissions.manageUsers(role)
  const { state: cloud, refresh: refreshCloud } = useCloudState(canSeeIssues)
  const backups = useBackups(canRestore)
  const users = useStore((state) => state.users)
  const setUsers = useStore((state) => state.setUsers)
  const hasUsers = users.length > 0

  React.useEffect(() => {
    if (!canManageUsers || hasUsers) return
    getUsers()
      .then((res) => {
        if (res.success && res.data) setUsers(res.data)
      })
      .catch(() => {})
  }, [canManageUsers, hasUsers, setUsers])

  const lastBackup = backups.backups === null ? undefined : (backups.backups[0] ?? null)
  // L'heure du contrôle change avec ce qu'il constate, pas à chaque frappe dans un champ.
  const checkedAt = React.useMemo(() => new Date(), [cloud, lastBackup]) // eslint-disable-line react-hooks/exhaustive-deps
  const points = React.useMemo(
    () => describeProtection({ lastBackup, cloud, sessionTimeout, activeAccounts: canManageUsers ? users.filter(isUserActive).length : undefined }, checkedAt),
    [lastBackup, cloud, sessionTimeout, canManageUsers, users, checkedAt]
  )
  const isKnown = cloud !== null && (!canRestore || lastBackup !== undefined)
  return { points, checkedAt, isKnown, cloud, refreshCloud, backups, canRestore, canSeeIssues }
}

function useNavItems({
  formData,
  errors,
  nextNumbers,
  protection,
}: {
  formData: Settings
  errors: Record<string, string[]>
  nextNumbers: NextNumbers | null
  protection: ReturnType<typeof useProtection>
}): SettingsNavItem[] {
  const update = useAppUpdate()
  const installedVersion = useAppVersion()
  const errorDot = (section: SettingsSection): SettingsNavItem["dot"] =>
    (SECTION_FIELDS.find(([id]) => id === section)?.[1] ?? []).some((field) => errors[field]?.length > 0) ? { tone: "corail", label: "Erreur à corriger" } : null

  const nextInvoice = nextNumbers && previewDocumentNumbers(formData, nextNumbers).facture
  const state = protectionHeadline(protection.points, protection.checkedAt)
  const warned = protection.isKnown && state.warnings > 0

  return [
    { id: "company", label: "Entreprise", hint: "Nom, NIF, logo", icon: Building2, tone: "royal", dot: errorDot("company") },
    { id: "model", label: "Modèle de document", hint: documentLookLabel(formData), icon: Palette, tone: "turquoise", dot: errorDot("model") },
    {
      id: "billing",
      label: "Factures et numéros",
      hint: nextInvoice ? `${nextInvoice.split("/")[0]} sera la prochaine` : "Codes, taxes, mentions",
      icon: Hash,
      tone: "violet",
      dot: errorDot("billing"),
    },
    { id: "bank", label: "Banque et règlement", hint: formData.bankName?.trim() || "Aucun compte indiqué", icon: Landmark, tone: "turquoise", dot: errorDot("bank") },
    {
      id: "security",
      label: "Protection des données",
      hint: !protection.isKnown ? "Sauvegardes, Cloud, accès" : warned ? state.title : "Tout est en ordre",
      icon: ShieldCheck,
      tone: "royal",
      dot: errorDot("security") ?? (warned ? { tone: "ambre", label: "À vérifier" } : null),
    },
    {
      id: "system",
      label: "Mises à jour",
      hint: update.version ? `Version ${update.version} ${update.status === "downloaded" ? "prête" : "disponible"}` : installedVersion ? `Version ${installedVersion}` : "Version et crédits",
      icon: CircleArrowUp,
      tone: "ambre",
      dot: update.version ? { tone: "ambre", label: "Nouvelle version" } : null,
    },
  ]
}
