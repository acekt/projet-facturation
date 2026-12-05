/**
 * Remplace toute occurrence d'un secret (brut ou encodé pour une URL) par « •••• » dans un message destiné au client.
 * R5 (complément de l'ADR-0098) : certaines erreurs réseau recopient l'adresse appelée ou les paramètres d'une requête.
 * Les valeurs de moins de 8 caractères sont ignorées : trop courtes pour être une clé, elles masqueraient du texte ordinaire.
 */
export function redactSecrets(message: string, secrets: ReadonlyArray<string | null | undefined>): string {
  let out = String(message ?? '');
  for (const raw of secrets) {
    const secret = (raw ?? '').trim();
    if (secret.length < 8) continue;
    for (const form of new Set([secret, encodeURIComponent(secret)])) {
      out = out.split(form).join('••••');
    }
  }
  return out;
}
