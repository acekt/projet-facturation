/**
 * next.config.mjs — Configuration Next.js pour Facturier (Desktop Electron)
 * =========================================================================
 *
 * ARCHITECTURE DE BUILD PRODUCTION :
 *
 * ❌ output: 'export' (statique) — INCOMPATIBLE avec nos API routes (/api/*)
 *    qui utilisent better-sqlite3. Un export statique supprime entièrement
 *    les Route Handlers Next.js, cassant toute la logique métier SQLite.
 *
 * ✅ output: 'standalone' — Génère un serveur Node.js autonome dans `.next/standalone`.
 *    Ce serveur embarqué reçoit les variables d'environnement explicitement
 *    passées par le processus Electron parent (voir main.js → spawnNextServer).
 *    Compatible electron-builder et packagé dans l'asar.
 *
 * FLUX DE BUILD PRODUCTION :
 *   npm run build:electron  →  next build  →  .next/standalone/server.js
 *   Electron main.js lance ce serveur en tant que processus enfant avec
 *   ELECTRON_USERDATA_PATH passé explicitement dans l'environnement.
 *
 * @type {import('next').NextConfig}
 */
const nextConfig = {

  // Autoriser Electron à se connecter au serveur Next en mode dev
  allowedDevOrigins: ['127.0.0.1', 'localhost'],

  transpilePackages: ["@workspace/ui", "@workspace/database"],
  typescript: {
    ignoreBuildErrors: false,
  },
  /*eslint: {
    ignoreDuringBuilds: true,
  },*/
  images: {
    // Pas de CDN d'images — app desktop offline
    unoptimized: true,
  },
  // Serveur Node.js autonome pour le packaging Electron
  output: 'standalone',
  // Exclut les sorties electron-builder (dist/) et les icônes (build/) du serveur autonome.
  // ATTENTION (M08-020, ADR-0091) : Next compare ces motifs « n'importe où dans le chemin »
  // (picomatch contains). Un motif nu 'dist/**' retirait aussi node_modules/next/dist et tout
  // dossier dist/ de dépendance → serveur embarqué sans 'next' (« Cannot find module 'next' »).
  //  - clé 'next-server' : chemins relatifs à la racine du monorepo (outputFileTracingRoot) ;
  //  - clé '/**' (routes) : chemins relatifs au dossier de l'application.
  outputFileTracingExcludes: {
    // data/ : bases du poste de développement, embarquées dans l'installateur de septembre 2026.
    'next-server': ['apps/desktop/dist/**', 'apps/desktop/build/**', 'apps/desktop/data/**', 'apps/desktop/facturier.db'],
    '/**': ['./dist/**', './build/**', './data/**', './facturier.db'],
  },
  serverExternalPackages: ['better-sqlite3', '@react-pdf/renderer', 'nodemailer'],
  compress: false,           // Electron gère la compression nativement
  productionBrowserSourceMaps: false,
  devIndicators: false,
  // ADR-0102 : `next dev` journalise par défaut les arguments des Server Functions, dont les mots de passe en
  // clair (connexion, installation, création d'utilisateur). Désactivé ; sans effet sur les builds de production.
  logging: {
    serverFunctions: false,
  },
  experimental: {
    optimizeCss: false,
    agentUpgrade: 'security',
    optimizePackageImports: ['lucide-react', 'recharts', 'framer-motion', '@radix-ui/react-icons'],
  },
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        // Désactive le proxy buffering pour permettre le bon fonctionnement
        // de React Suspense & Streaming via le serveur interne / Electron
        source: '/:path*{/}?',
        headers: [
          {
            key: 'X-Accel-Buffering',
            value: 'no',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            // ADR-0103 : `worker-src 'self' blob:` — pdfkit (via fflate) décompresse les images PNG du PDF dans un
            // worker `blob:` créé par le script de la page. Sans directive, `script-src` s'applique, le worker est
            // bloqué et la génération du PDF (logo) reste bloquée sur « Génération du PDF... » sans erreur.
            key: 'Content-Security-Policy',
            value: "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self' data: https://*.supabase.co wss://*.supabase.co http://127.0.0.1:* http://localhost:*; object-src 'none'; frame-ancestors 'none';",
          },
        ],
      },
    ];
  },
  webpack: (config, { dev, isServer }) => {

    if (!isServer) {
      config.resolve.alias = {
        ...config.resolve.alias,
        'exceljs': 'exceljs/dist/exceljs.min.js',
      };
    }

    if (dev) {
      config.cache = false;
      config.watchOptions = {
        ...config.watchOptions,
        ignored: [
          '**/data/**',
          '**/*.sqlite*',
          '**/test-results/**',
          '**/tests/artifacts/**'
        ]
      };
    }

    return config;
  },
}

export default nextConfig
