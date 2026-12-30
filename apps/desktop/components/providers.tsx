"use client"

import * as React from "react"
import { ThemeProvider } from "next-themes"
import { ErrorBoundary } from "react-error-boundary"
import { Button } from "@workspace/ui/components/button"
import { Illustration } from "@workspace/ui/components/illustration"
import { Toaster } from "@workspace/ui/components/sonner"
import { CloudSyncRunner } from "@/components/cloud-sync-runner"
import { UpdateRestartPrompt } from "@/components/update-restart-prompt"
import {
  attemptAutoChunkReload,
  CHUNK_RELOAD_STORAGE_KEY,
  isChunkLoadError,
} from "@/components/error-boundary"

export function FallbackError({ error, resetErrorBoundary }: { error: any; resetErrorBoundary: (...args: any[]) => void }) {
  const chunkError = isChunkLoadError(error)

  React.useEffect(() => {
    attemptAutoChunkReload(error)
  }, [error])

  const handleRetry = () => {
    if (chunkError && typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem(CHUNK_RELOAD_STORAGE_KEY)
      } catch {
        // ignore
      }
      window.location.reload()
      return
    }
    resetErrorBoundary()
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-6 text-center">
      <Illustration name="bouclier" className="h-24 w-auto" />
      <h1 className="mt-5 text-2xl font-bold tracking-[-0.022em]">Cet écran n'a pas pu s'afficher</h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        Vos données sont intactes&nbsp;: elles sont enregistrées sur ce poste. Réessayez, l'écran se rouvrira.
      </p>
      <Button className="mt-6" onClick={handleRetry}>Réessayer</Button>
      <details className="mt-6 w-full max-w-lg text-left text-sm">
        <summary className="mx-auto w-fit rounded-md px-2 py-1 text-muted-foreground">Détail technique</summary>
        <code className="mt-2 block max-h-40 overflow-auto rounded-xl bg-secondary p-4 font-code text-xs break-words">
          {error?.message || String(error || "Erreur inconnue")}
        </code>
      </details>
    </div>
  )
}

let hasReportedReady = false;

export function Providers({ children }: { children: React.ReactNode }) {
  React.useEffect(() => {
    if (!hasReportedReady && typeof window !== "undefined" && window.electron?.reportAppReady) {
      hasReportedReady = true;
      window.electron.reportAppReady().catch(() => {});
    }
    if (typeof window !== "undefined") {
      const clearReloadGuard = setTimeout(() => {
        try {
          window.sessionStorage.removeItem(CHUNK_RELOAD_STORAGE_KEY);
        } catch {
          // ignore
        }
      }, 5000);
      return () => clearTimeout(clearReloadGuard);
    }
  }, []);

  // Safety net anti-blocage Radix UI (gel de document.body.style.pointerEvents = 'none')
  React.useEffect(() => {
    if (typeof window === "undefined") return;

    // Interception des rejets non gérés de type Event (ex: échec de chargement d'image ou média)
    const handleRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      if (
        reason instanceof Event ||
        (reason && typeof reason === "object" && ("target" in reason || "type" in reason))
      ) {
        event.preventDefault();
        console.warn("[Global Safety] Intercepted unhandled DOM Event rejection:", reason?.type || reason);
      }
    };
    window.addEventListener("unhandledrejection", handleRejection);

    if (!window.MutationObserver) return () => window.removeEventListener("unhandledrejection", handleRejection);
    const cleanup = () => {
      const anyActiveOverlay = document.querySelector(
        '[data-state="open"][role="dialog"], [data-state="open"][role="alertdialog"], [data-radix-portal] [data-state="open"]'
      );
      if (!anyActiveOverlay && document.body.style.pointerEvents === "none") {
        document.body.style.pointerEvents = "";
      }
    };
    const observer = new MutationObserver(cleanup);
    observer.observe(document.body, { attributes: true, attributeFilter: ["style"] });
    return () => {
      window.removeEventListener("unhandledrejection", handleRejection);
      observer.disconnect();
    };
  }, []);

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange={false}
    >
      <ErrorBoundary FallbackComponent={FallbackError}>
        <CloudSyncRunner />
        <UpdateRestartPrompt />
        {children}
      </ErrorBoundary>
      <Toaster />
    </ThemeProvider>
  )
}
