'use client';

import * as React from 'react';
import { ArrowLeft, CircleAlert, Loader2 } from 'lucide-react';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import { DetailsNote } from '@/components/features/common/DetailsDialog';
import { FieldRow } from '@/components/features/common/FieldRow';
import { PasswordInput } from '@/components/features/common/PasswordInput';
import { PasswordStrengthIndicator } from '@/components/editor/PasswordStrengthIndicator';
import { useSetupWizard } from '../hooks/useSetupWizard';
import { StepFrame } from './StepFrame';

interface StepAdminProps {
  wizard: ReturnType<typeof useSetupWizard>;
}

export function StepAdmin({ wizard }: StepAdminProps) {
  const {
    companyName,
    name,
    handleAdminNameChange,
    username,
    setUsername,
    setIsUsernameCustom,
    email,
    setEmail,
    password,
    setPassword,
    phone,
    setPhone,
    loading,
    setStep,
    handleSubmit,
    errors,
    submitError,
    errorCount,
    clearError,
  } = wizard;

  return (
    <StepFrame
      title="Votre compte administrateur"
      errorCount={errorCount}
      onSubmit={handleSubmit}
      foot={
        <>
          {submitError && (
            <div role="alert" className="pb-4">
              <DetailsNote icon={CircleAlert} tone="corail">
                {submitError}
              </DetailsNote>
            </div>
          )}
          <div className="flex items-center gap-3">
            <Button type="button" variant="outline" size="lg" onClick={() => setStep(1)} disabled={loading}>
              <ArrowLeft />
              Retour
            </Button>
            <Button type="submit" size="lg" className="flex-1" disabled={loading}>
              {loading && <Loader2 className="size-5 animate-spin" />}
              {loading ? 'Création de votre espace…' : 'Lancer Facturier'}
            </Button>
          </div>
        </>
      }
    >
      <div className="space-y-6">
        <p className="text-pretty text-muted-foreground">
          Ce compte gère <strong className="font-semibold text-foreground">{companyName.trim() || 'votre entreprise'}</strong>&nbsp;:
          documents, utilisateurs et paramètres.
        </p>

        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
          <FieldRow id="admin-name" label="Nom et prénom" required error={errors.name}>
            {(aria) => (
              <Input
                {...aria}
                value={name}
                onChange={(e) => handleAdminNameChange(e.target.value)}
                autoComplete="name"
                maxLength={255}
                disabled={loading}
                autoFocus
              />
            )}
          </FieldRow>

          <FieldRow id="admin-username" label="Identifiant de connexion" required error={errors.username} hint="Plus court à taper que l'e-mail.">
            {(aria) => (
              <Input
                {...aria}
                value={username}
                onChange={(e) => {
                  const value = e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '');
                  setIsUsernameCustom(value !== '');
                  setUsername(value);
                  clearError('username');
                }}
                autoCapitalize="none"
                spellCheck={false}
                maxLength={255}
                disabled={loading}
              />
            )}
          </FieldRow>

          <FieldRow id="admin-email" label="E-mail de connexion" required error={errors.email} className="col-span-full">
            {(aria) => (
              <Input
                {...aria}
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  clearError('email');
                }}
                autoComplete="email"
                maxLength={255}
                disabled={loading}
              />
            )}
          </FieldRow>

          <div className="col-span-full space-y-3">
            <FieldRow id="admin-password" label="Mot de passe" required error={errors.password}>
              {(aria) => (
                <PasswordInput
                  {...aria}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    clearError('password');
                  }}
                  autoComplete="new-password"
                  maxLength={255}
                  disabled={loading}
                />
              )}
            </FieldRow>
            <PasswordStrengthIndicator password={password} />
          </div>

          <FieldRow id="admin-phone" label="Téléphone" optional error={errors.phone} className="col-span-full">
            {(aria) => (
              <Input
                {...aria}
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  clearError('phone');
                }}
                maxLength={255}
                disabled={loading}
              />
            )}
          </FieldRow>
        </div>
      </div>
    </StepFrame>
  );
}
