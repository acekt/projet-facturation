/**
 * Root Layout — Facturier (Desktop Electron)
 *
 * Corrections AXE 2 :
 *  ✅ Suppression de @vercel/analytics (tentait des requêtes réseau vers vitals.vercel-insights.com)
 *  ✅ Suppression de next/font/google (télécharge Geist depuis fonts.googleapis.com — bloqué offline)
 *  ✅ Police Figtree embarquée (ADR-0109) : next/font/local, aucun téléchargement, « Segoe UI » en repli
 *  ✅ Métadonnées SEO réduites au strict minimum (sans description publique)
 *  ✅ user-select: none appliqué globalement via CSS (voir globals.css)
 *  ✅ `.zone-fenetre` en premier dans le corps : elle déplace la fenêtre, qui n'a pas de barre de titre (ADR-0109)
 */
import type { Metadata } from 'next'
import localFont from 'next/font/local'
import { Providers } from '@/components/providers'
import { AppErrorBoundary } from '@/components/error-boundary'
import './globals.css'

const figtree = localFont({
  src: '../../../packages/ui/src/fonts/figtree-latin-wght-normal.woff2',
  variable: '--font-figtree',
  weight: '300 900',
  display: 'swap',
})

export const metadata: Metadata = {
  title: "Facturier — Gestion & Facturation",
  // Pas de description SEO pour cette app desktop offline
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="fr" suppressHydrationWarning className={`${figtree.variable} bg-background`}>
      <body className="font-sans antialiased bg-background text-foreground">
        <div className="zone-fenetre" aria-hidden="true" />
        <AppErrorBoundary>
          <Providers>
            {children}
          </Providers>
        </AppErrorBoundary>
        {/* ❌ Analytics Vercel supprimé — app offline, pas de tracking réseau */}
      </body>
    </html>
  )
}
