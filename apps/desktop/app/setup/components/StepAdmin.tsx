'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import { ChevronLeft, CircleAlert, Loader2 } from 'lucide-react';
import { FieldRow, focusFirstInvalid } from '@/components/features/common/FieldRow';
import { PasswordInput } from '@/components/features/common/PasswordInput';
import { PasswordStrengthIndicator } from '@/components/editor/PasswordStrengthIndicator';
import { useSetupWizard } from '../hooks/useSetupWizard';

interface StepAdminProps {
  wizard: ReturnType<typeof useSetupWizard>;
}

const FIELD_CLASS = 'bg-secondary/50 border-border';

export function StepAdmin({ wizard }: StepAdminProps) {
  const {
    companyName,
    legalForm,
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
  const formRef = React.useRef<HTMLFormElement>(null);

  React.useEffect(() => {
    if (errorCount > 0) focusFirstInvalid(formRef.current);
  }, [errorCount]);

  return (
    <motion.form
      ref={formRef}
      key="step-2"
      initial={{ opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -12 }}
      transition={{ duration: 0.2 }}
      onSubmit={handleSubmit}
      noValidate
      className="space-y-6"
    >
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Votre compte administrateur</h1>
        <p className="text-sm text-muted-foreground">
          Ce compte gère <strong className="font-medium text-foreground">{companyName || 'votre entreprise'}</strong>
          {legalForm ? ` (${legalForm})` : ''} : utilisateurs, paramètres et documents.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FieldRow id="admin-name" label="Nom et prénom" required error={errors.name}>
          {(aria) => (
            <Input
              {...aria}
              value={name}
              onChange={(e) => handleAdminNameChange(e.target.value)}
              autoComplete="name"
              maxLength={255}
              className={FIELD_CLASS}
              disabled={loading}
              autoFocus
            />
          )}
        </FieldRow>

        <FieldRow id="admin-username" label="Identifiant de connexion" required error={errors.username} hint="Plus court à taper que l'e-mail">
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
              className={FIELD_CLASS}
              disabled={loading}
            />
          )}
        </FieldRow>

        <FieldRow id="admin-email" label="E-mail de connexion" required error={errors.email} className="sm:col-span-2">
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
              className={FIELD_CLASS}
              disabled={loading}
            />
          )}
        </FieldRow>

        <div className="sm:col-span-2 space-y-3">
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

        <FieldRow id="admin-phone" label="Téléphone" optional error={errors.phone} className="sm:col-span-2">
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
              className={FIELD_CLASS}
              disabled={loading}
            />
          )}
        </FieldRow>
      </div>

      {submitError && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          <CircleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      )}

      <div className="sticky bottom-0 bg-background pt-3 pb-5 border-t border-border/40 z-10 flex items-center gap-3">
        <Button type="button" variant="outline" onClick={() => setStep(1)} disabled={loading} className="h-11 gap-2">
          <ChevronLeft className="w-4 h-4" />
          <span>Retour</span>
        </Button>
        <Button type="submit" className="flex-1 h-11 font-semibold" disabled={loading}>
          {loading && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
          {loading ? 'Création de votre espace…' : 'Lancer Facturier'}
        </Button>
      </div>
    </motion.form>
  );
}
