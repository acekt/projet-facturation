"use client";

import * as React from "react";
import { unstable_rethrow } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { AuthError } from "@/components/auth/auth-screen";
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
  const [showPassword, setShowPassword] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [state, formAction, isSubmitting] = React.useActionState(submitLogin, { message: null });
  const passwordRef = React.useRef<HTMLInputElement>(null);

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
      setShowPassword(false);
      setMessage(null);
    },
    []
  );

  // Soumission manuelle : l'action de formulaire native réinitialise les champs ; l'adresse doit rester saisie.
  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    setMessage(null);
    const data = new FormData(e.currentTarget);
    React.startTransition(() => formAction(data));
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="email" className="text-xs font-medium">
          Adresse e-mail
        </Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="nom@exemple.com"
          className="h-10"
          required
          autoFocus
          readOnly={isSubmitting}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="password" className="text-xs font-medium">
          Mot de passe
        </Label>
        <div className="relative">
          <Input
            ref={passwordRef}
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-10 pr-10"
            required
            readOnly={isSubmitting}
            aria-invalid={message ? true : undefined}
            aria-describedby={message ? "login-error" : undefined}
          />
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            className="absolute right-1 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:text-foreground cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
            aria-pressed={showPassword}
          >
            {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {message && <AuthError id="login-error">{message}</AuthError>}

      <Button type="submit" disabled={isSubmitting} aria-busy={isSubmitting} className="w-full h-10">
        {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {isSubmitting ? "Connexion…" : "Se connecter"}
      </Button>
    </form>
  );
}
