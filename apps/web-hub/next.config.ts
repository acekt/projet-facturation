import type { NextConfig } from "next";

/**
 * Audit 24/12 (H4) : connect-src n'autorisait que *.supabase.co, en dur. Un Supabase local, auto-hébergé ou derrière
 * un domaine personnalisé était bloqué par le navigateur. L'origine configurée (NEXT_PUBLIC_SUPABASE_URL) est ajoutée,
 * avec son équivalent WebSocket pour le temps réel.
 */
function supabaseConnectSources(): string {
  const sources = new Set(["https://*.supabase.co", "wss://*.supabase.co"]);
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (raw) {
    try {
      const url = new URL(raw);
      sources.add(url.origin);
      sources.add(`${url.protocol === "http:" ? "ws:" : "wss:"}//${url.host}`);
    } catch {
      // URL invalide : seules les origines Supabase Cloud restent autorisées
    }
  }
  return Array.from(sources).join(" ");
}

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    cpus: 4,
    authInterrupts: true,
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
  transpilePackages: ["@workspace/ui", "@workspace/database"],
  async headers() {
    return [
      {
        source: '/:path*{/}?',
        headers: [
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
            key: 'Content-Security-Policy',
            value: `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self' ${supabaseConnectSources()}; object-src 'none'; frame-ancestors 'none';`,
          },
        ],
      },
    ];
  },
};

export default nextConfig;
