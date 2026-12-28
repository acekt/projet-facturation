"use client"

/**
 * DataSync — Pont entre l'API Next.js et le store Zustand
 * =========================================================
 * L'utilisateur authentifié étant déjà injecté dans le store par le Server Component
 * protecteur via ProtectedAppShell, DataSync ne fait plus aucun appel réseau à /api/auth/me
 * ni aucune redirection.
 *
 * Il exécute en priorité le bootstrap atomique unifié (`getInitialAppBootstrap`)
 * en 1 seul aller-retour IPC/HTTP afin d'hydrater simultanément toutes les tranches
 * Zustand (clients, devis, factures, services, paiements, paramètres, avoirs,
 * stock, métriques du tableau de bord, livre de comptes, utilisateurs et audit)
 * avant de déverrouiller `isDataLoaded = true`.
 */

import * as React from "react"
import { useStore } from "@/lib/store"
import { toast } from "sonner"
import { getClients } from "@/app/actions/client.actions"
import { getServices } from "@/app/actions/service.actions"
import { getSettings } from "@/app/actions/settings.actions"
import { getCreditNotes } from "@/app/actions/credit-note.actions"
import { getQuotes } from "@/app/actions/quote.actions"
import { getInvoices } from "@/app/actions/invoice.actions"
import { getPayments } from "@/app/actions/payment.actions"
import { getInitialAppBootstrap } from "@/app/actions/dashboard.actions"

export function DataSync() {
  const userId = useStore(state => state.user?.id)

  const setClients      = useStore(state => state.setClients)
  const setQuotes       = useStore(state => state.setQuotes)
  const setInvoices     = useStore(state => state.setInvoices)
  const setServices     = useStore(state => state.setServices)
  const setPayments     = useStore(state => state.setPayments)
  const setSettings     = useStore(state => state.setSettings)
  const setCreditNotes  = useStore(state => state.setCreditNotes)
  const setIsDataLoaded = useStore(state => state.setIsDataLoaded)

  const fetchedUserIdRef = React.useRef<string | null | undefined>(null)
  const [refreshTick, setRefreshTick] = React.useState(0)

  // Rafraîchissement déclenché par la synchronisation Cloud (données tirées de Supabase)
  React.useEffect(() => {
    const onRefresh = () => setRefreshTick(t => t + 1)
    window.addEventListener('facturier:data-refresh', onRefresh)
    return () => window.removeEventListener('facturier:data-refresh', onRefresh)
  }, [])

  React.useEffect(() => {
    if (!userId) return
    const key = `${userId}:${refreshTick}`
    if (fetchedUserIdRef.current === key) return

    fetchedUserIdRef.current = key

    const controller = new AbortController()

    const fetchAllData = async () => {
      // Optimisation Context7 : ne jamais masquer l'interface avec un écran blanc
      // si des données existent déjà dans le store (cache instantané)
      const state = useStore.getState();
      const hasExistingData = state.clients.length > 0 || state.invoices.length > 0 || state.isDataLoaded;
      if (!hasExistingData && refreshTick === 0) {
        setIsDataLoaded(false);
      }

      try {
        // 1. Essai du Bootstrap Atomique Unifié (1 seul aller-retour IPC/HTTP au lieu de 12)
        const bootstrapRes = await getInitialAppBootstrap().catch(() => null)
        if (bootstrapRes && bootstrapRes.success && bootstrapRes.data) {
          const b = bootstrapRes.data
          const now = Date.now()
          const currentState = useStore.getState()

          const nextDashboardCache = { ...currentState.dashboardCache }
          if (b.dashboardByRange) {
            for (const [rangeKey, rangeMetrics] of Object.entries(b.dashboardByRange)) {
              if (rangeMetrics) {
                nextDashboardCache[rangeKey] = { data: rangeMetrics, fetchedAt: now }
              }
            }
          }

          const nextLedgerCache = { ...currentState.ledgerCache }
          if (b.initialLedger) {
            nextLedgerCache[b.initialLedger.cacheKey] = {
              entries: b.initialLedger.entries,
              summary: b.initialLedger.summary,
              facets: b.initialLedger.facets,
              fetchedAt: now,
            }
          }

          const nextAuditCache = { ...currentState.auditCache }
          if (b.initialAudit) {
            nextAuditCache[b.initialAudit.cacheKey] = {
              logs: b.initialAudit.logs,
              totalCount: b.initialAudit.totalCount,
              fetchedAt: now,
            }
          }

          // Hydratation atomique en 1 seul cycle de rendu React (Zéro flash de valeurs à 0)
          useStore.setState({
            clients: Array.isArray(b.clients) ? b.clients : currentState.clients,
            services: Array.isArray(b.services) ? b.services : currentState.services,
            settings: b.settings ? { ...currentState.settings, ...b.settings } : currentState.settings,
            creditNotes: Array.isArray(b.creditNotes) ? b.creditNotes : currentState.creditNotes,
            quotes: Array.isArray(b.quotes) ? b.quotes : currentState.quotes,
            invoices: Array.isArray(b.invoices) ? b.invoices : currentState.invoices,
            payments: Array.isArray(b.payments) ? b.payments : currentState.payments,
            stockCatalog: Array.isArray(b.stockCatalog) ? b.stockCatalog : currentState.stockCatalog,
            lowStockAlerts: Array.isArray(b.lowStockAlerts) ? b.lowStockAlerts : currentState.lowStockAlerts,
            lastStockFetchAt: now,
            dashboardMetrics: b.dashboardMetrics || currentState.dashboardMetrics,
            dashboardCache: nextDashboardCache,
            ledgerCache: nextLedgerCache,
            users: Array.isArray(b.users) && b.users.length > 0 ? b.users : currentState.users,
            auditCache: nextAuditCache,
            isDataLoaded: true,
          })
          return
        }

        // 2. Fallback individuel (utile pour les tests unitaires mockant les actions individuelles)
        const endpoints = [
          { action: getClients,       setter: setClients },
          { action: getServices,      setter: setServices },
          { action: getSettings,      setter: setSettings },
          { action: getCreditNotes,   setter: setCreditNotes },
          { action: getQuotes,        setter: setQuotes },
          { action: getInvoices,      setter: setInvoices },
          { action: getPayments,      setter: setPayments },
        ]

        const results = await Promise.allSettled(
          endpoints.map(ep => ep.action().then((res: any) => res?.success ? res.data : null).catch(() => null))
        )

        results.forEach((res, idx) => {
          if (res.status === 'fulfilled' && res.value) {
            const normalizedData = res.value.data !== undefined ? res.value.data : res.value
            endpoints[idx].setter(normalizedData)
          }
        })

        // Zéro délai artificiel : déverrouillage immédiat
        void useStore.getState().refreshStockData(refreshTick > 0)
        setIsDataLoaded(true)

      } catch (error) {
        if (error instanceof Error && error.name !== 'AbortError') {
          console.error('[DataSync] Erreur critique de synchronisation:', error.message)
          toast.error(
            "Erreur de synchronisation des données. Veuillez vérifier le serveur local.",
            { id: 'datasync-error', duration: 6000 }
          )
        }
        void useStore.getState().refreshStockData(refreshTick > 0)
        setIsDataLoaded(true)
      }
    }

    fetchAllData()

    return () => {
      controller.abort()
      fetchedUserIdRef.current = null
    }
  }, [
    userId,
    refreshTick,
    setClients,
    setQuotes,
    setInvoices,
    setServices,
    setPayments,
    setSettings,
    setCreditNotes,
    setIsDataLoaded
  ])

  return null
}
