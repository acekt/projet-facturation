import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { SetupService } from '@/lib/services/SetupService';
import LoginClient from './login-client';

export const instant = false;

export default async function LoginPage() {
  // M08-023 : better-sqlite3 est synchrone, sa requête s'exécuterait pendant le pré-rendu de `next build`,
  // sur la base de construction vide → page figée en redirection vers /setup dans l'installeur.
  // connection() reporte la lecture à la requête réelle, sur la base locale du poste.
  await connection();
  if (!SetupService.isInitialized()) {
    redirect('/setup');
  }

  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Chargement...</div>}>
      <LoginClient />
    </Suspense>
  );
}
