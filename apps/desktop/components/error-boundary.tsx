"use client"

/**
 * AppErrorBoundary — Mur de protection contre les crashes React
 * ==============================================================
 * En contexte Electron/Desktop, un crash React sans Error Boundary
 * produit un écran BLANC TOTAL — sans message, sans possibilité de
 * récupération. L'utilisateur pense que l'application est gelée.
 *
 * Ce composant intercepte toute exception non gérée dans l'arbre
 * de composants enfants et affiche un écran de récupération propre
 * avec un bouton "Recharger" et les détails de l'erreur.
 */

import * as React from "react"
import { RefreshCw } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { Illustration } from "@workspace/ui/components/illustration"

export const CHUNK_RELOAD_STORAGE_KEY = 'facturier:chunk-reload-attempted'

/**
 * Détecte les erreurs de chargement de chunk Webpack / Next.js (ex: timeout dev server).
 */
export function isChunkLoadError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const err = error as { name?: unknown; message?: unknown }
  const name = typeof err.name === 'string' ? err.name : ''
  const message = typeof err.message === 'string' ? err.message : ''
  return (
    name === 'ChunkLoadError' ||
    /Loading chunk .+ failed|Loading chunk|Failed to fetch dynamically imported module|ChunkLoadError/i.test(message)
  )
}

/**
 * Tente un rechargement automatique unique (protégé par sessionStorage) en cas de ChunkLoadError.
 */
export function attemptAutoChunkReload(error: unknown): boolean {
  if (typeof window === 'undefined' || !isChunkLoadError(error)) {
    return false
  }
  try {
    if (window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY) === '1') {
      return false
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, '1')
    window.location.reload()
    return true
  } catch {
    return false
  }
}

interface ErrorBoundaryState {
  hasError: boolean
  error: Error | null
  errorInfo: React.ErrorInfo | null
}

interface ErrorBoundaryProps {
  children: React.ReactNode
  /** Message de fallback personnalisé (optionnel) */
  fallbackMessage?: string
}

export class AppErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    }
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    this.setState({ errorInfo })
    // En production Electron, loguer vers le fichier de logs
    console.error('[AppErrorBoundary] Crash capturé:', error.message, errorInfo.componentStack)
    attemptAutoChunkReload(error)
  }

  handleReload = () => {
    try {
      if (typeof window !== 'undefined') {
        window.sessionStorage.removeItem(CHUNK_RELOAD_STORAGE_KEY)
      }
    } catch {
      // ignore
    }
    // Réinitialiser l'état de l'Error Boundary
    this.setState({ hasError: false, error: null, errorInfo: null })
    // Forcer un rechargement de la fenêtre si la réinitialisation de l'état ne suffit pas
    window.location.reload()
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-8 text-center">
        <Illustration name="bouclier" className="h-24 w-auto" />
        <h1 className="mt-5 text-2xl font-bold tracking-[-0.022em]">L&apos;application s&apos;est arrêtée</h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          {this.props.fallbackMessage ||
            "Vos données sont en sécurité\u00a0: la base de données n'a pas été touchée. Rechargez l'application pour continuer."}
        </p>
        <Button className="mt-6" onClick={this.handleReload}>
          <RefreshCw aria-hidden="true" />
          Recharger l&apos;application
        </Button>
        {this.state.error && (
          <details className="mt-6 w-full max-w-lg text-left text-sm">
            <summary className="mx-auto w-fit rounded-md px-2 py-1 text-muted-foreground">Détail technique</summary>
            <pre className="mt-2 max-h-48 overflow-auto rounded-xl bg-secondary p-4 font-code text-xs whitespace-pre-wrap break-words">
              {this.state.error.name}: {this.state.error.message}
              {this.state.errorInfo?.componentStack}
            </pre>
          </details>
        )}
      </div>
    )
  }
}
