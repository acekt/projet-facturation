import { Cloud, CloudAlert, CloudCheck, CloudOff, HardDrive, type LucideIcon } from "lucide-react"

export interface CloudState {
  enabled: boolean
  /** Nul tant que la session Cloud enregistrée n'a pas été relue. */
  connected: boolean | null
  lastSyncAt: string | null
  lastError: string | null
  lastErrorAt: string | null
  /** Lignes refusées par le Cloud ; nul pour un opérateur, qui n'a pas à les traiter. */
  failures: number | null
}

/** Ce que l'on peut affirmer sur les données, sans jamais dire « à jour » quand un envoi a échoué. */
export function describeDataStatus(state: CloudState | null): { label: string; icon: LucideIcon; title: string; hint: string } {
  if (!state) return { label: "Données", icon: Cloud, title: "Vos données", hint: "Lecture de l'état en cours." }
  if (!state.enabled) {
    return { label: "Sur ce poste", icon: HardDrive, title: "Vos données restent sur ce poste", hint: "La copie dans le Cloud est désactivée." }
  }
  if (state.connected === false) {
    return {
      label: "Cloud fermé",
      icon: CloudOff,
      title: "La session Cloud est fermée",
      hint: "Vos données sont enregistrées sur ce poste. Reconnectez-vous pour reprendre la copie dans le Cloud.",
    }
  }
  if (state.lastError || state.failures) {
    return {
      label: "À vérifier",
      icon: CloudAlert,
      title: state.lastError ? "La dernière synchronisation a échoué" : "Des lignes n'ont pas pu être envoyées",
      hint: state.lastError ?? "Rien n'est perdu : elles sont enregistrées sur ce poste.",
    }
  }
  if (!state.lastSyncAt) {
    return { label: "En attente", icon: Cloud, title: "Première synchronisation à venir", hint: "Vos données sont déjà enregistrées sur ce poste." }
  }
  return { label: "À jour", icon: CloudCheck, title: "Vos données sont en sécurité", hint: "Enregistrées sur ce poste, copiées dans le Cloud." }
}
