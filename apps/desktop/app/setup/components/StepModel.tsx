'use client';

import * as React from 'react';
import { DocumentColorChoice, DocumentModelChoice } from '@/components/features/settings/DocumentModelPicker';
import { draftSettings, useSetupWizard } from '../hooks/useSetupWizard';

/** Mêmes choix que « Modèle de document » dans les paramètres. */
export function StepModel({ wizard }: { wizard: ReturnType<typeof useSetupWizard> }) {
  const settings = draftSettings(wizard);

  return (
    <div className="space-y-6">
      <p className="text-pretty text-muted-foreground">
        Le même modèle pour vos factures, devis et avoirs. Vous pourrez en changer dans les paramètres.
      </p>
      <DocumentModelChoice settings={settings} onChange={wizard.setDocumentModel} />
      <div className="space-y-3">
        <h2 className="text-sm leading-none font-semibold">Couleur</h2>
        <DocumentColorChoice settings={settings} onChange={wizard.setDocumentColor} />
      </div>
    </div>
  );
}
