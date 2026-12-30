import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { SetupService } from '@/lib/services/SetupService';
import SetupClient from './setup-client';

export const instant = false;

export default async function SetupPage() {
  // M08-023 : lecture de la base à la requête réelle, jamais pendant le pré-rendu de `next build`
  // (sinon l'assistant reste affiché sur un poste déjà configuré).
  await connection();
  if (SetupService.isInitialized()) {
    redirect('/login');
  }
  return (
    <Suspense fallback={<div className="h-dvh bg-[#0b2170]" />}>
      <SetupClient />
    </Suspense>
  );
}
