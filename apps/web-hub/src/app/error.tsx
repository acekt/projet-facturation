"use client";

import { ErrorScreen } from "@/components/admin/error-screen";

/** Erreur hors des pages d'administration, ou pendant la vérification des droits : l'écran par défaut était en anglais. */
export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorScreen error={error} retry={retry} full />;
}
