"use client";

import * as React from "react";
import { unstable_rethrow } from "next/navigation";
import { Loader2, LockKeyhole, LogIn, Mail } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { FieldRow } from "@workspace/ui/components/field-row";
import { Input } from "@workspace/ui/components/input";
import { PasswordInput } from "@workspace/ui/components/password-input";
import { AUTH_FIELD_CLASS, AUTH_SUBMIT_CLASS, AuthError, FieldWithIcon } from "@/components/auth/auth-screen";
import { useFieldErrors } from "@/lib/use-field-errors";
import { login, type LoginState } from "./actions";

/** Hub injoignable : l'action échoue sans réponse. L'écran d'erreur remplaçait alors le formulaire. */
async function submitLogin(prev: LoginState, data: FormData): Promise<LoginState> {
  try {
    return await login(prev, data);
  } catch (err) {
    unstable_rethrow(err);
    return { message: "Le Hub ne répond pas. Vérifiez la connexion, puis réessayez." };
  }
}

export function LoginForm() {
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [message, setMessage] = React.useState<string | null>(null);
  const [state, formAction, isSubmitting] = React.useActionState(submitLogin, { message: null });
  const passwordRef = React.useRef<HTMLInputElement>(null);
  const { errors, check, recheck, clear } = useFieldErrors();

  React.useEffect(() => {
    setMessage(state.message);
    if (state.message) {
      setPassword("");
      passwordRef.current?.focus();
    }
  }, [state]);

  // Next.js garde l'écran quitté dans la page, caché (Cache Components) : le mot de passe n'y reste pas (ADR-0106).
  React.useLayoutEffect(
    () => () => {
      setPassword("");
      setMessage(null);
      clear();
    },
    [clear]
  );

  // Soumission manuelle : l'action de formulaire native réinitialise les champs ; l'adresse doit rester saisie.
  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting || !check(e.currentTarget)) return;
    setMessage(null);
    const data = new FormData(e.currentTarget);
    React.startTransition(() => formAction(data));
  };

  return (
    <form noValidate onSubmit={handleSubmit} onInput={(e) => recheck(e.currentTarget)} className="flex flex-col gap-[18px] [@media(max-height:719px)]:gap-3.5">
      {message && <AuthError id="login-error">{message}</AuthError>}

      <FieldRow id="email" label="Adresse e-mail" error={errors.email}>
        {(aria) => (
          <FieldWithIcon icon={Mail}>
            <Input
              {...aria}
              name="email"
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nom@exemple.com"
              className={AUTH_FIELD_CLASS}
              required
              autoFocus
              readOnly={isSubmitting}
            />
          </FieldWithIcon>
        )}
      </FieldRow>

      <FieldRow id="password" label="Mot de passe" error={errors.password}>
        {(aria) => (
          <FieldWithIcon icon={LockKeyhole}>
            <PasswordInput
              {...aria}
              ref={passwordRef}
              name="password"
              autoComplete="current-password"
              placeholder="Votre mot de passe"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={AUTH_FIELD_CLASS}
              required
              readOnly={isSubmitting}
              {...(message && !errors.password ? { "aria-invalid": true, "aria-describedby": "login-error" } : {})}
            />
          </FieldWithIcon>
        )}
      </FieldRow>

      <Button type="submit" size="lg" disabled={isSubmitting} aria-busy={isSubmitting} className={AUTH_SUBMIT_CLASS}>
        {isSubmitting ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <LogIn className="size-5" aria-hidden="true" />}
        {isSubmitting ? "Connexion…" : "Se connecter"}
      </Button>
    </form>
  );
}
