"use client";

import * as React from "react";
import { Check, Loader2, Minus } from "lucide-react";
import { getUsers, createUser, updateUser as updateUserService } from "@/app/actions/user.actions";
import { Button } from "@workspace/ui/components/button"
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal";
import { Input } from "@workspace/ui/components/input";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { userCreateSchema, userUpdateSchema } from "@/lib/validations";
import { EditorHeader } from "@/components/editor/EditorHeader";
import { UserRoleSelector } from "@/components/editor/UserRoleSelector";
import { PasswordStrengthIndicator } from "@/components/editor/PasswordStrengthIndicator";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { FieldRow, focusFirstInvalid } from "@/components/features/common/FieldRow";
import { PageLoading } from "@/components/features/common/PageLoading";
import { PasswordInput } from "@/components/features/common/PasswordInput";
import { SwitchRow } from "@/components/features/common/SwitchRow";
import { UnsavedChangesDialog } from "@/components/features/common/UnsavedChangesDialog";
import { describeActionError, fieldErrorsOf } from "@/lib/utils/action-error";
import { AccessBadge } from "@/components/pages/users/UserPreview";
import type { UserResponse } from "@/lib/types/api";
import { cn } from "@/lib/utils";
import { ROLE_RIGHTS, roleLabel } from "@/lib/utils/role-rights";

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

  if (isLoading) return <PageLoading label="Chargement de l'utilisateur…" />;

  return (
    <div className="@container/editeur flex h-full min-h-0 flex-col gap-4">
      <EditorHeader
        title={editingId ? "Modifier l'utilisateur" : "Nouvel utilisateur"}
        status={editingId ? "Coordonnées, rôle et accès de ce compte." : "Donnez accès à Facturier à une personne de votre équipe."}
        onBack={handleBackSafe}
        backLabel="Retour aux utilisateurs"
      />

      <div className="flex min-h-0 flex-1 gap-5 pb-1">
        <form ref={formRef} onSubmit={handleSubmit} noValidate className="panel @container/formulaire flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 divide-y divide-border overflow-y-auto overscroll-contain px-6">
            <FormSection title="Identité">
              <FieldRow id="name" label="Nom complet" required error={errors.name}>
                {(aria) => <Input {...aria} value={formData.name} onChange={(e) => setField("name", e.target.value)} autoFocus={!editingId} />}
              </FieldRow>
              <div className="grid gap-4 @min-[560px]/formulaire:grid-cols-2">
                <FieldRow
                  id="email"
                  label="Adresse e-mail"
                  required={!editingId}
                  error={errors.email}
                  hint={editingId ? "Identifiant de connexion, il ne se modifie pas." : "Elle servira d'identifiant de connexion."}
                >
                  {(aria) => <Input {...aria} type="email" value={formData.email} onChange={(e) => setField("email", e.target.value)} autoComplete="off" disabled={!!editingId} />}
                </FieldRow>
                <FieldRow id="phone" label="Téléphone" optional error={errors.phone}>
                  {(aria) => <Input {...aria} type="tel" value={formData.phone} onChange={(e) => setField("phone", e.target.value)} />}
                </FieldRow>
              </div>
            </FormSection>

            <FormSection title="Rôle et accès">
              <UserRoleSelector
                value={formData.role}
                onChange={(val) => setField("role", val)}
                disabled={isSelf}
                disabledMessage="Vous ne pouvez pas modifier votre propre rôle."
                error={errors.role}
              />
              <SwitchRow
                id="is_active"
                label="Compte actif"
                hint={
                  isSelf
                    ? "Vous ne pouvez pas désactiver votre propre compte."
                    : "Un compte désactivé ne peut pas se connecter. Ses documents et son historique sont conservés."
                }
                checked={formData.is_active}
                onCheckedChange={(checked) => setField("is_active", checked)}
                disabled={isSelf}
                className="pt-1"
              />
            </FormSection>

            <FormSection title="Mot de passe">
              <FieldRow
                id="password"
                label={editingId ? "Nouveau mot de passe" : "Mot de passe provisoire"}
                required={!editingId}
                optional={!!editingId}
                error={errors.password}
                hint={
                  !editingId
                    ? undefined
                    : isSelf
                      ? "Laissez vide pour garder le mot de passe actuel."
                      : "Laissez vide pour garder le mot de passe actuel. S'il change, il devra être renouvelé à la prochaine connexion."
                }
              >
                {(aria) => <PasswordInput {...aria} value={formData.password} onChange={(e) => setField("password", e.target.value)} autoComplete="new-password" />}
              </FieldRow>
              <PasswordStrengthIndicator password={formData.password} isOptional={!!editingId} />
              {!editingId && (
                <SwitchRow
                  id="force_password_change"
                  label="Demander un nouveau mot de passe à la première connexion"
                  hint="Recommandé&nbsp;: la personne choisit alors un mot de passe connu d'elle seule."
                  checked={formData.force_password_change}
                  onCheckedChange={(checked) => setField("force_password_change", checked)}
                  className="pt-1"
                />
              )}
            </FormSection>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-border bg-surface-sunken px-6 py-4">
            <Button type="button" variant="outline" onClick={handleBackSafe} disabled={isSubmitting}>
              Annuler
            </Button>
            <Button type="submit" disabled={isSubmitting} title="Ctrl + S">
              {isSubmitting && <Loader2 className="animate-spin motion-reduce:animate-none" />}
              {isSubmitting ? "Enregistrement…" : editingId ? "Enregistrer" : "Créer le compte"}
            </Button>
          </div>
        </form>

        <BadgeStage name={formData.name.trim()} email={formData.email.trim()} role={formData.role} isActive={formData.is_active} />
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
    </div>
  );
}

function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  const titleId = React.useId();
  return (
    <section aria-labelledby={titleId} className="space-y-4 py-5">
      <h2 id={titleId} className="title-card">{title}</h2>
      {children}
    </section>
  );
}

/** À droite : le badge tel qu'il s'affichera dans l'équipe, et ce que le rôle choisi permet. */
function BadgeStage({ name, email, role, isActive }: { name: string; email: string; role: "admin" | "user"; isActive: boolean }) {
  return (
    <aside
      aria-label="Aperçu du compte"
      className="hidden w-[372px] shrink-0 flex-col overflow-y-auto overscroll-contain rounded-[20px] bg-[radial-gradient(90%_60%_at_50%_0%,#2f66ff_0%,#1546d6_46%,#0b2a8c_100%)] px-6 pt-10 pb-6 text-white @min-[900px]/editeur:flex"
    >
      <div className="flex flex-1 items-center justify-center pb-7">
        <AccessBadge name={name} email={email} role={role} isActive={isActive} />
      </div>
      <h2 className="text-base font-bold">{isActive ? `Ce que peut faire un ${roleLabel(role).toLowerCase()}` : "Compte désactivé\u00a0: aucune connexion possible"}</h2>
      <ul className={cn("pt-2 text-sm", !isActive && "opacity-60")}>
        {ROLE_RIGHTS.map(({ label, allows }) => {
          const yes = allows(role);
          const Icon = yes ? Check : Minus;
          return (
            <li key={label} className={cn("flex items-center gap-2.5 py-1.5", !yes && "text-[#b4c5f7]")}>
              <Icon aria-hidden="true" className="size-4 shrink-0" strokeWidth={yes ? 2.8 : 2} />
              <span className="sr-only">{yes ? "Oui\u00a0: " : "Non\u00a0: "}</span>
              {label}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
