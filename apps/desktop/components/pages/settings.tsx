"use client"

import * as React from "react"
import { Save, ShieldAlert } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { PageHeader } from "@/components/features/common/PageHeader"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@workspace/ui/components/tabs"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { useStore } from "@/lib/store"
import { useShallow } from "zustand/react/shallow"
import { toast } from "sonner"
import { updateSettings } from "@/app/actions/settings.actions"
import { UpdateManager } from "@/components/features/settings/UpdateManager"
import { CloudSyncSettingsCard } from "@/components/features/settings/CloudSyncSettingsCard"
import { SyncIssuesCard } from "@/components/features/settings/SyncIssuesCard"
import { BackupRestoreCard } from "@/components/features/settings/BackupRestoreCard"
import { CompanySettingsTab } from "@/components/features/settings/CompanySettingsTab"
import { BillingSettingsTab } from "@/components/features/settings/BillingSettingsTab"
import { BankSettingsTab } from "@/components/features/settings/BankSettingsTab"
import { SecuritySettingsTab } from "@/components/features/settings/SecuritySettingsTab"
import { UnsavedChangesDialog } from "@/components/features/common/UnsavedChangesDialog"
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts"
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard"
import { Permissions } from "@/lib/permissions"
import { describeActionError } from "@/lib/utils/action-error"
import type { Settings } from "@/lib/store"

type SettingsTab = "company" | "billing" | "bank" | "security" | "system"

/** Onglet où se corrige chaque réglage : sert au point rouge et à l'ouverture de l'onglet en erreur. */
const TAB_FIELDS: ReadonlyArray<readonly [SettingsTab, ReadonlyArray<keyof Settings>]> = [
  ["company", ["companyName", "legalForm", "email", "phone", "nif", "rccm", "address", "logo"]],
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

/** Un champ vidé et un champ jamais rempli (`null`) sont la même chose pour l'utilisateur. */
const sameValue = (a: unknown, b: unknown) => (a ?? "") === (b ?? "")

const changedFields = (data: Settings, baseline: Settings) =>
  (Object.keys(data) as Array<keyof Settings>).filter((key) => !sameValue(data[key], baseline[key]))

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
  const [activeTab, setActiveTab] = React.useState<SettingsTab>("company")
  const [errors, setErrors] = React.useState<Record<string, string[]>>({})
  const [isSaving, setIsSaving] = React.useState(false)

  React.useEffect(() => {
    const next = toFormData(settings)
    setForm((prev) => {
      const kept = Object.fromEntries(changedFields(prev.data, prev.baseline).map((key) => [key, prev.data[key]]))
      return { data: { ...next, ...kept }, baseline: next }
    })
  }, [settings])

  const isDirty = isAdmin && changedFields(form.data, form.baseline).length > 0
  const unsavedGuard = useUnsavedChangesGuard({ isDirty })
  const tabHasError = (tab: SettingsTab) =>
    (TAB_FIELDS.find(([id]) => id === tab)?.[1] ?? []).some((field) => errors[field]?.length > 0)

  const handleSave = async () => {
    if (!isAdmin || isSaving) return
    const failure = "Les paramètres n'ont pas pu être enregistrés."
    setIsSaving(true)
    try {
      // Exclure les champs non reconnus par le schéma Zod (ex: 'id')
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id, ...payload } = formData as typeof formData & { id?: number }
      const response = await updateSettings(payload)

      if (!response.success) {
        const details = response.details as unknown
        if (details && typeof details === "object") {
          const fieldErrors = details as Record<string, string[]>
          setErrors(fieldErrors)
          const tab = TAB_FIELDS.find(([, fields]) => fields.some((field) => fieldErrors[field]?.length > 0))?.[0]
          if (tab) setActiveTab(tab)
        }
        toast.error(describeActionError(response, failure))
        return
      }

      const saved = { ...useStore.getState().settings, ...response.data } as Settings
      setForm({ data: toFormData(saved), baseline: toFormData(saved) })
      setSettings(saved)
      setErrors({})
      toast.success("Paramètres enregistrés.")
    } catch {
      toast.error(failure)
    } finally {
      setIsSaving(false)
    }
  }

  // Raccourci ergonomique Ctrl+S / Cmd+S (Loi de Fitts)
  useKeyboardShortcuts({
    onSave: handleSave,
    enabled: isAdmin,
  })

  if (!isDataLoaded) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-muted-foreground font-medium">Chargement des paramètres…</p>
        </div>
      </div>
    )
  }

  const errorDot = (tab: SettingsTab) =>
    tabHasError(tab) ? (
      <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-destructive">
        <span className="sr-only">Erreur à corriger</span>
      </span>
    ) : null

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      <Tabs value={activeTab} onValueChange={(tab) => setActiveTab(tab as SettingsTab)} className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {/* En-tête fixe en haut */}
        <div className="shrink-0 pb-4 border-b border-border space-y-4">
          {!isAdmin && (
            <Alert variant="default" className="bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-900/50">
              <ShieldAlert className="h-4 w-4" />
              <AlertDescription className="font-medium">
                Lecture seule : seul un administrateur peut modifier ces paramètres.
              </AlertDescription>
            </Alert>
          )}

          <PageHeader
            title="Paramètres"
            description="Configurez votre entreprise et vos préférences de facturation"
            actions={
              isAdmin ? (
                <Button
                  onClick={handleSave}
                  disabled={isSaving || !isDirty}
                  className="gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {isSaving ? "Enregistrement…" : "Enregistrer (Ctrl+S)"}
                </Button>
              ) : undefined
            }
          />

          <TabsList className="bg-secondary p-1 rounded-xl flex-wrap">
            <TabsTrigger value="company" className="rounded-lg px-6 relative cursor-pointer">
              Entreprise
              {errorDot("company")}
            </TabsTrigger>
            <TabsTrigger value="billing" className="rounded-lg px-6 relative cursor-pointer">
              Facturation
              {errorDot("billing")}
            </TabsTrigger>
            <TabsTrigger value="bank" className="rounded-lg px-6 relative cursor-pointer">
              Banque
              {errorDot("bank")}
            </TabsTrigger>
            <TabsTrigger value="security" className="rounded-lg px-6 relative cursor-pointer">
              Sécurité
              {errorDot("security")}
            </TabsTrigger>
            <TabsTrigger value="system" className="rounded-lg px-6 relative cursor-pointer">
              Système
            </TabsTrigger>
          </TabsList>
        </div>

        {/* Zone de contenu scrollable sur toute la largeur */}
        <div className="flex-1 overflow-y-auto min-h-0 pt-4 pr-2 pb-10">
          <TabsContent value="company" className="mt-0 outline-none">
            <CompanySettingsTab
              formData={formData}
              setFormData={setFormData}
              errors={errors}
              setErrors={setErrors}
              isAdmin={isAdmin}
            />
          </TabsContent>

          <TabsContent value="billing" className="mt-0 outline-none">
            <BillingSettingsTab
              formData={formData}
              setFormData={setFormData}
              errors={errors}
              setErrors={setErrors}
              isAdmin={isAdmin}
            />
          </TabsContent>

          <TabsContent value="bank" className="mt-0 outline-none">
            <BankSettingsTab
              formData={formData}
              setFormData={setFormData}
              errors={errors}
              isAdmin={isAdmin}
            />
          </TabsContent>

          <TabsContent value="security" className="mt-0 outline-none">
            <SecuritySettingsTab
              formData={formData}
              setFormData={setFormData}
              errors={errors}
              setErrors={setErrors}
              isAdmin={isAdmin}
            />
          </TabsContent>

          <TabsContent value="system" className="mt-0 outline-none">
            <CloudSyncSettingsCard isAdmin={isAdmin} />
            {Permissions.manageSyncIssues(user?.role) && <SyncIssuesCard />}
            {Permissions.restoreBackup(user?.role) && <BackupRestoreCard />}
            <UpdateManager />
          </TabsContent>
        </div>
      </Tabs>
      <UnsavedChangesDialog {...unsavedGuard} subject="vos paramètres" />
    </div>
  )
}
