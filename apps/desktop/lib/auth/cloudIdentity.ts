import { createClient } from '@supabase/supabase-js';

/**
 * Vérification serveur d'une identité Cloud (correction F1, lot L1, ADR-0098).
 *
 * Le jeton d'accès Supabase est contrôlé auprès de Supabase (`auth.getUser`), puis le rôle, l'organisation et
 * l'état du compte sont lus dans `profiles` AVEC ce même jeton (les politiques RLS s'appliquent).
 * Rien de ce que l'écran transmet (rôle, tenant, identifiant) n'est utilisé pour décider.
 *
 * Module serveur uniquement : il n'est importé que par des Server Actions.
 */
export interface VerifiedCloudIdentity {
  userId: string;
  email: string;
  /** Rôle du profil Cloud, en minuscules (« admin », « user », ou ancienne orthographe). */
  rawRole: string;
  tenantId: string;
  isActive: boolean;
}

/** Renvoie l'identité vérifiée, ou `null` si le jeton est invalide, le profil absent ou sans organisation. */
export async function verifyCloudIdentity(accessToken: string): Promise<VerifiedCloudIdentity | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon || !accessToken) return null;

  const sb = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userErr } = await sb.auth.getUser(accessToken);
  const user = userData?.user;
  if (userErr || !user?.id) return null;

  const { data: profile, error: profileErr } = await sb
    .from('profiles')
    .select('id, tenant_id, role, is_active')
    .eq('id', user.id)
    .maybeSingle();
  if (profileErr || !profile) return null;

  const p = profile as { tenant_id?: string | null; role?: string | null; is_active?: boolean | null };
  const tenantId = typeof p.tenant_id === 'string' ? p.tenant_id.trim() : '';
  if (!tenantId) return null;

  return {
    userId: user.id,
    email: (user.email || '').toLowerCase().trim(),
    rawRole: (p.role || '').toLowerCase().trim(),
    tenantId,
    // Colonne absente ou nulle : le compte est considéré actif (valeur par défaut du schéma Cloud).
    isActive: p.is_active !== false,
  };
}
