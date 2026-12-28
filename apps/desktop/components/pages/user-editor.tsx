"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { ArrowLeft, User, Lock } from "lucide-react";
import { getUsers, createUser, updateUser as updateUserService } from "@/app/actions/user.actions";
import { Card, CardContent, CardHeader, CardTitle } from "@workspace/ui/components/card";
import { Button } from "@workspace/ui/components/button"
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { Switch } from "@workspace/ui/components/switch";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { userCreateSchema, userUpdateSchema } from "@/lib/validations";
import { UserSummaryCard } from "@/components/editor/UserSummaryCard";
import { UserRoleSelector } from "@/components/editor/UserRoleSelector";
import { PasswordStrengthIndicator } from "@/components/editor/PasswordStrengthIndicator";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { FieldRow, focusFirstInvalid } from "@/components/features/common/FieldRow";
import { PasswordInput } from "@/components/features/common/PasswordInput";
import { UnsavedChangesDialog } from "@/components/features/common/UnsavedChangesDialog";
import { describeActionError, fieldErrorsOf } from "@/lib/utils/action-error";
import type { UserResponse } from "@/lib/types/api";

type UserForm = {
  name: string;
  email: string;
  phone: string;
  role: "admin" | "user";
  password: string;
  force_password_change: boolean;
  is_active: boolean;
};

const BLANK_USER_FORM: UserForm = {
  name: "",
  email: "",
  phone: "",
  role: "user",
  password: "",
  force_password_change: true,
  is_active: true,
};

const toForm = (user: UserResponse): UserForm => ({
  name: user.name || "",
  email: user.email || "",
  phone: user.phone || "",
  role: user.role === "admin" ? "admin" : "user",
  password: "",
  force_password_change: Boolean(user.force_password_change),
  is_active: Boolean(user.is_active),
});

interface UserEditorProps {
  onBack: () => void;
  editingId?: string | null;
}

export function UserEditor({ onBack, editingId }: UserEditorProps) {
  const currentUser = useStore((s) => s.user);
  const setUsers = useStore((s) => s.setUsers);
  const setCurrentUser = useStore((s) => s.setUser);
  const isSelf = Boolean(editingId) && editingId === currentUser?.id;
  const [initialForm] = React.useState<UserForm | null>(() => {
    const cached = editingId ? useStore.getState().users.find((u) => u.id === editingId) : null;
    return cached ? toForm(cached) : null;
  });

  const [isLoading, setIsLoading] = React.useState(Boolean(editingId && !initialForm));
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const submitLockRef = React.useRef(false);
  const [createdUser, setSuccessModalData] = React.useState<UserResponse | null>(null);
  const formRef = React.useRef<HTMLFormElement>(null);

  // `baseline` : valeurs enregistrées. Elle dit si la saisie a été modifiée, et suit la version relue au serveur.
  const [{ data: formData, baseline }, setForm] = React.useState(() => ({
    data: initialForm ?? BLANK_USER_FORM,
    baseline: initialForm ?? BLANK_USER_FORM,
  }));
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const setField = <K extends keyof UserForm>(field: K, value: UserForm[K]) => {
    setForm((prev) => ({ ...prev, data: { ...prev.data, [field]: value } }));
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const { [field]: _cleared, ...rest } = prev;
      return rest;
    });
  };

  const onBackRef = React.useRef(onBack);
  onBackRef.current = onBack;

  React.useEffect(() => {
    if (!editingId) return;
    let isMounted = true;
    const fail = (message: string) => {
      if (!isMounted || initialForm) return;
      toast.error(message);
      onBackRef.current();
    };

    getUsers()
      .then((res) => {
        if (!isMounted) return;
        if (!res.success || !res.data) {
          fail(describeActionError(res, "L'utilisateur n'a pas pu être chargé."));
          return;
        }
        const user = res.data.find((u) => u.id === editingId);
        if (!user) {
          fail("Cet utilisateur n'existe plus.");
          return;
        }
        const next = toForm(user);
        // Une saisie déjà commencée n'est jamais écrasée par la version relue.
        setForm((prev) => (prev.data === prev.baseline ? { data: next, baseline: next } : { ...prev, baseline: next }));
      })
      .catch(() => fail("L'utilisateur n'a pas pu être chargé."))
      .finally(() => { if (isMounted) setIsLoading(false); });

    return () => {
      isMounted = false;
    };
  }, [editingId, initialForm]);

  const isDirty = !createdUser && (Object.keys(formData) as Array<keyof UserForm>).some((key) => formData[key] !== baseline[key]);
  const unsavedGuard = useUnsavedChangesGuard({ isDirty });
  const handleBackSafe = () => unsavedGuard.guardNavigation(onBack);

  useKeyboardShortcuts({
    onSave: () => formRef.current?.requestSubmit(),
    onEscape: handleBackSafe,
    enabled: !createdUser && !isSubmitting,
  });

  const validateForm = () => {
    const values = {
      ...formData,
      name: formData.name.trim(),
      email: formData.email.trim(),
      phone: formData.phone.trim(),
    };
    const result = editingId
      ? userUpdateSchema.safeParse(values)
      : userCreateSchema.safeParse({ ...values, username: values.email });

    if (!result.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of result.error.errors) {
        // L'identifiant n'a pas de champ à lui : c'est l'adresse e-mail. Son erreur se range (et s'efface) avec elle.
        const field = issue.path[0] === "username" ? "email" : String(issue.path[0] ?? "");
        // Le premier message d'un champ est le plus utile (« requis » avant « trop court »).
        if (field && !nextErrors[field]) nextErrors[field] = issue.message;
      }
      setErrors(nextErrors);
      focusFirstInvalid(formRef.current);
      return null;
    }

    setErrors({});
    return values;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    const values = validateForm();
    if (!values) return;

    const failure = editingId ? "L'utilisateur n'a pas pu être modifié." : "L'utilisateur n'a pas pu être créé.";
    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      const password = values.password ? { password: values.password, force_password_change: !isSelf } : {};
      const res = editingId
        ? await updateUserService(editingId, {
            name: values.name,
            phone: values.phone,
            role: values.role,
            is_active: values.is_active,
            ...password,
          })
        : await createUser({ ...values, username: values.email });

      if (!res.success) {
        const { username, ...rejected } = fieldErrorsOf(res);
        if (username && !rejected.email) rejected.email = username;
        if (Object.keys(rejected).length > 0) {
          setErrors(rejected);
          focusFirstInvalid(formRef.current);
        }
        toast.error(describeActionError(res, failure));
        return;
      }

      const refreshed = await getUsers().catch(() => null);
      if (refreshed?.success && refreshed.data) setUsers(refreshed.data);

      if (!editingId) {
        setSuccessModalData(res.data as UserResponse);
        return;
      }
      // Son propre nom est affiché en haut de l'écran : il suit la modification sans attendre la reconnexion.
      if (isSelf && currentUser) setCurrentUser({ ...currentUser, name: values.name });
      toast.success("Utilisateur modifié.");
      onBack();
    } catch (err) {
      console.error("[UserEditor] Enregistrement impossible :", err);
      toast.error(failure);
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-muted-foreground text-sm font-medium">Chargement de l&apos;utilisateur…</div>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="flex flex-col h-full overflow-hidden"
    >
      {/* Zone Haute Fixe : En-tête */}
      <div className="shrink-0 pb-4 border-b border-border bg-background z-10 flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={handleBackSafe} className="cursor-pointer">
          <ArrowLeft className="w-4 h-4 mr-2" />
          Retour
        </Button>
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">
            {editingId ? "Modifier l'utilisateur" : "Nouvel utilisateur"}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {editingId ? "Coordonnées, rôle et accès de ce compte" : "Donnez accès à Facturier à un membre de votre équipe"}
          </p>
        </div>
      </div>

      {/* Zone Corps Défilable */}
      <div className="flex-1 overflow-y-auto min-h-0 pt-4 pr-1">
        <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            {/* INFORMATIONS PERSONNELLES */}
            <Card className="bg-card border-border shadow-sm gap-4">
              <CardHeader>
                <CardTitle className="text-foreground font-semibold text-base flex items-center gap-2">
                  <User className="w-4 h-4 text-primary" />
                  Identité et coordonnées
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <FieldRow id="name" label="Nom complet" required error={errors.name}>
                  {(aria) => (
                    <Input
                      {...aria}
                      value={formData.name}
                      onChange={(e) => setField("name", e.target.value)}
                      autoFocus={!editingId}
                      className="bg-secondary/50 border-border"
                    />
                  )}
                </FieldRow>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FieldRow
                    id="email"
                    label="Adresse e-mail"
                    required={!editingId}
                    error={errors.email}
                    hint={editingId ? "Elle sert d'identifiant de connexion et ne peut pas être modifiée." : "Elle servira d'identifiant de connexion."}
                  >
                    {(aria) => (
                      <Input
                        {...aria}
                        type="email"
                        value={formData.email}
                        onChange={(e) => setField("email", e.target.value)}
                        autoComplete="off"
                        className="bg-secondary/50 border-border"
                        disabled={!!editingId}
                      />
                    )}
                  </FieldRow>

                  <FieldRow id="phone" label="Téléphone" optional error={errors.phone}>
                    {(aria) => (
                      <Input
                        {...aria}
                        type="tel"
                        value={formData.phone}
                        onChange={(e) => setField("phone", e.target.value)}
                        className="bg-secondary/50 border-border"
                      />
                    )}
                  </FieldRow>
                </div>
              </CardContent>
            </Card>

            {/* SÉLECTION VISUELLE DE RÔLE & STATUT */}
            <Card className="bg-card border-border shadow-sm gap-4">
              <CardContent className="space-y-4">
                <UserRoleSelector
                  value={formData.role}
                  onChange={(val) => setField("role", val)}
                  disabled={isSelf}
                  disabledMessage="Vous ne pouvez pas modifier votre propre rôle"
                  error={errors.role}
                />

                <div className="flex items-center justify-between p-3.5 rounded-xl bg-secondary/40 border border-border mt-4">
                  <div className="space-y-0.5">
                    <Label htmlFor="is_active" className="text-sm font-medium text-foreground">Compte actif</Label>
                    <p className="text-xs text-muted-foreground">
                      {isSelf
                        ? "Vous ne pouvez pas désactiver votre propre compte."
                        : "Un compte inactif ne peut pas se connecter. Ses documents et son historique sont conservés."}
                    </p>
                  </div>
                  <Switch
                    id="is_active"
                    checked={formData.is_active}
                    onCheckedChange={(checked) => setField("is_active", checked)}
                    disabled={isSelf}
                  />
                </div>
              </CardContent>
            </Card>

            {/* SÉCURITÉ & MOT DE PASSE */}
            <Card className="bg-card border-border shadow-sm gap-4">
              <CardHeader>
                <CardTitle className="text-foreground font-semibold text-base flex items-center gap-2">
                  <Lock className="w-4 h-4 text-primary" />
                  Mot de passe
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-3">
                  <FieldRow
                    id="password"
                    label={editingId ? "Nouveau mot de passe" : "Mot de passe provisoire"}
                    required={!editingId}
                    error={errors.password}
                    hint={
                      !editingId
                        ? undefined
                        : isSelf
                          ? "Laissez vide pour garder le mot de passe actuel."
                          : "Laissez vide pour garder le mot de passe actuel. S'il change, il devra être renouvelé à la prochaine connexion."
                    }
                  >
                    {(aria) => (
                      <PasswordInput
                        {...aria}
                        value={formData.password}
                        onChange={(e) => setField("password", e.target.value)}
                        autoComplete="new-password"
                      />
                    )}
                  </FieldRow>
                  <PasswordStrengthIndicator password={formData.password} isOptional={!!editingId} />
                </div>

                {!editingId && (
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-secondary/40 border border-border mt-3">
                    <div className="space-y-0.5">
                      <Label htmlFor="force_password_change" className="text-sm font-medium text-foreground">
                        Demander un nouveau mot de passe à la première connexion
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Recommandé : la personne choisit alors un mot de passe connu d&apos;elle seule.
                      </p>
                    </div>
                    <Switch
                      id="force_password_change"
                      checked={formData.force_password_change}
                      onCheckedChange={(checked) => setField("force_password_change", checked)}
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* RÉCAPITULATIF FLOTTANT */}
          <div className="space-y-6">
            <UserSummaryCard
              name={formData.name}
              email={formData.email}
              role={formData.role}
              isActive={formData.is_active}
              isSubmitting={isSubmitting}
              isEditing={!!editingId}
            />
          </div>
        </div>
      </form>
    </div>

      <CreationSuccessModal
        isOpen={createdUser !== null}
        onOpenChange={(open) => { if (!open) onBack(); }}
        title="Utilisateur créé"
        subtitle="Transmettez-lui son identifiant et son mot de passe provisoire."
        details={[
          { label: "Nom complet", value: createdUser?.name ?? "" },
          { label: "Identifiant", value: createdUser?.email ?? "" },
          { label: "Rôle", value: createdUser?.role === "admin" ? "Administrateur" : "Opérateur" },
          { label: "Téléphone", value: createdUser?.phone || "—" },
          {
            label: "Première connexion",
            value: createdUser?.force_password_change ? "Nouveau mot de passe demandé" : "Mot de passe conservé",
          },
        ]}
        onClose={onBack}
        closeLabel="Retour aux utilisateurs"
      />
      <UnsavedChangesDialog {...unsavedGuard} subject="cet utilisateur" />
    </motion.div>
  );
}
