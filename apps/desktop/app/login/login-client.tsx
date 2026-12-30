"use client";

import { loginUser, syncSupabaseSession } from "@/app/actions/auth.actions";
import { ensureCloudAccountAction } from "@/app/actions/sync.actions";
import { supabaseSession } from "@/lib/auth/supabaseSession";
import { toUserMessage } from "@/lib/utils/action-error";
import { isValidEmail, EMAIL_ERROR } from "@/lib/utils/contact";
import { PasswordInput } from "@/components/features/common/PasswordInput";
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useStore } from "@/lib/store";
import { AuthScene } from "@workspace/ui/components/auth-scene";
import { BrandLogo } from "@workspace/ui/components/brand-logo";
import { Illustration } from "@workspace/ui/components/illustration";
import { Input } from "@workspace/ui/components/input";
import { Button } from "@workspace/ui/components/button";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { Label } from "@workspace/ui/components/label";
import { toast } from "sonner";
import { CircleAlert, Info, Loader2, LockKeyhole, LogIn, Mail, ShieldCheck, Users } from "lucide-react";
import { AccountField } from "@/components/auth/account-field";
import { ForgotPassword, LocalSpace } from "@/components/auth/login-popovers";
import { DetailsNote } from "@/components/features/common/DetailsDialog";
import { ThemeToggle } from "@/components/theme-toggle";
import { UpdateButton } from "@/components/layout/update-button";
import {
  forgetAccount,
  readRememberedAccounts,
  readRememberedUsername,
  rememberAccount,
  type RememberedAccount,
} from "@/lib/auth/remembered-accounts";
import { useWindowControls } from "@/lib/hooks/useWindowControls";

/** Délai avant rechargement complet si router.push("/") n'a pas abouti. */
const LOGIN_NAVIGATION_FALLBACK_MS = 8_000;

const INVALID_CREDENTIALS = "E-mail, identifiant ou mot de passe incorrect.";

const REDIRECT_ERRORS: Record<string, string> = {
  forbidden: "Ce compte n'a pas accès à cette application.",
  session_expired: "Votre session a expiré. Reconnectez-vous pour continuer.",
};

/** Message à garder sous les yeux tant que la personne n'a pas corrigé : une notification disparaît trop vite. */
type FormMessage = { tone: "error" | "info"; text: string };

export default function LoginClient() {
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isRedirecting, setIsRedirecting] = React.useState(false);
  const [rememberMe, setRememberMe] = React.useState(false);
  const [accounts, setAccounts] = React.useState<RememberedAccount[]>([]);
  // Compte retenu sur ce poste, choisi au lieu d'être tapé. `username` garde toujours l'identifiant envoyé.
  const [account, setAccount] = React.useState<RememberedAccount | null>(null);
  const [isForgotPassword, setIsForgotPassword] = React.useState(false);
  const [message, setMessage] = React.useState<FormMessage | null>(null);

  // Next.js garde l'écran quitté dans la page, caché (Cache Components). Sans cela, le mot de passe y restait après la
  // connexion, et un retour en arrière montrait un formulaire bloqué sur « Connexion… » (ADR-0106).
  React.useLayoutEffect(
    () => () => {
      setPassword("");
      setIsSubmitting(false);
      setIsRedirecting(false);
      setMessage(null);
    },
    []
  );
  const passwordRef = React.useRef<HTMLInputElement>(null);
  useWindowControls("light");

  const fail = (text: string) => setMessage({ tone: "error", text });
  const typedIdentifierRef = React.useRef("");
  const switchMode = (forgot: boolean) => {
    // Un identifiant (« h.ondo ») n'est pas une adresse : il n'est pas recopié dans le champ E-mail,
    // et il est rendu au retour.
    if (forgot) {
      typedIdentifierRef.current = username;
      if (!isValidEmail(username.trim())) setUsername("");
    } else if (account) {
      setUsername(account.identifier);
    } else if (!username.trim()) {
      setUsername(typedIdentifierRef.current);
    }
    setIsForgotPassword(forgot);
    setMessage(null);
  };

  const chooseAccount = (next: RememberedAccount) => {
    setAccount(next);
    setUsername(next.identifier);
    setPassword("");
    setRememberMe(true);
    setMessage(null);
  };
  const typeAccount = () => {
    setAccount(null);
    setUsername("");
    setPassword("");
    setRememberMe(false);
    setMessage(null);
  };
  const handleForget = (forgotten: RememberedAccount) => {
    const left = forgetAccount(forgotten.identifier);
    setAccounts(left);
    if (forgotten.identifier !== account?.identifier) return;
    if (left[0]) chooseAccount(left[0]);
    else typeAccount();
  };
  /** Le curseur va dans le champ qu'il reste à remplir. */
  const focusNextField = () => requestAnimationFrame(() => (document.getElementById("username") ?? passwordRef.current)?.focus());

  const router = useRouter();
  const searchParams = useSearchParams();
  const setUser = useStore((state) => state.setUser);

  // Préchauffer la compilation de la page d'accueil (Dashboard) dès l'affichage du login
  // pour que Next.js précompile la route pendant que l'utilisateur saisit ses identifiants
  React.useEffect(() => {
    try {
      router.prefetch("/");
    } catch {
      // Ignorer
    }
  }, [router]);

  React.useEffect(() => {
    window.electron?.reportAppReady?.();
  }, []);

  // Comptes retenus sur ce poste : le dernier utilisé est déjà choisi, il ne reste que le mot de passe à taper.
  React.useLayoutEffect(() => {
    const saved = readRememberedAccounts();
    setAccounts(saved);
    if (saved[0]) {
      setAccount(saved[0]);
      setUsername(saved[0].identifier);
      setRememberMe(true);
      requestAnimationFrame(() => passwordRef.current?.focus());
      return;
    }
    const username = readRememberedUsername();
    if (username) {
      setUsername(username);
      setRememberMe(true);
    }
  }, []);

  // Gérer l'affichage des erreurs provenant des redirections du middleware
  React.useEffect(() => {
    const errorParam = searchParams.get("error");
    if (errorParam) {
      // Nettoyer l'URL sans recharger la page
      const url = new URL(window.location.href);
      url.searchParams.delete("error");
      window.history.replaceState({}, "", url.toString());

      setMessage({
        tone: errorParam === "session_expired" ? "info" : "error",
        text: REDIRECT_ERRORS[errorParam] ?? "Une erreur est survenue. Reconnectez-vous.",
      });
    }
  }, [searchParams]);

  // Retour après une déconnexion automatique pour inactivité (mission 09, lot 1).
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("reason") === "idle") {
      setMessage({ tone: "info", text: "Votre session a été fermée après une période d'inactivité. Reconnectez-vous pour continuer." });
    }
  }, []);

  // Soumission du formulaire
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isRedirecting) return;
    const cleanEmail = username.trim();
    if (!cleanEmail || !password) {
      fail(!cleanEmail ? "Saisissez votre e-mail ou votre identifiant." : "Saisissez votre mot de passe.");
      if (cleanEmail) passwordRef.current?.focus();
      else document.getElementById("username")?.focus();
      return;
    }
    setMessage(null);
    setIsSubmitting(true);

    let loggedUser: any = null;
    // Refus : le message reste affiché et le curseur revient sur le mot de passe, prêt à être retapé.
    const refuse = (text: string) => {
      fail(text);
      setIsSubmitting(false);
      requestAnimationFrame(() => passwordRef.current?.select());
    };

    try {
      // 1. PRIORITÉ STRICTE LOCAL-FIRST (Vérification SQLite immédiate en <15ms)
      const localRes = await loginUser({ username: cleanEmail, password });
      if (localRes.success) {
        const localRole = (localRes.data.user.role || '').toLowerCase().trim();
        if (localRole === 'superadmin' || localRole === 'super_admin' || cleanEmail.toLowerCase().includes('superadmin')) {
          refuse("Ce compte gère la plateforme\u00a0: connectez-vous au Hub, pas à cette application.");
          return;
        }
        loggedUser = localRes.data.user;
        // Le compte Cloud est ouvert avec l'adresse e-mail, même si la personne s'est connectée avec son identifiant.
        const cloudEmail = localRes.data.user.email || cleanEmail;

        // Connexion Supabase asynchrone non-bloquante pour la synchronisation Cloud,
        // uniquement si la synchronisation Cloud est activée sur ce poste (réglage du 2026-11-23).
        // Audit 24/12 (D9) : un refus n'est plus seulement journalisé. Pour un administrateur sans compte Cloud
        // (synchronisation activée après le setup), le compte est créé puis la connexion Cloud est retentée ;
        // sinon l'utilisateur est prévenu que la synchronisation ne tournera pas.
        void supabaseSession.ensureEnabled().then(async (cloudEnabled) => {
          if (!cloudEnabled) return;
          try {
            await supabaseSession.login(cloudEmail, password);
          } catch (cloudErr: any) {
            const msg = String(cloudErr?.message || "");
            const invalidCredentials = /invalid login credentials|invalid_credentials/i.test(msg) || cloudErr?.status === 400;
            if (invalidCredentials) {
              const created = await ensureCloudAccountAction(password).catch(() => null);
              if (created?.success && created.data.status === "done") {
                try {
                  await supabaseSession.login(cloudEmail, password);
                  toast.success("Compte Cloud créé\u00a0: la synchronisation de ce poste est active.");
                  return;
                } catch {
                  // Repli sur l'avertissement ci-dessous
                }
              }
              toast.warning(
                created && !created.success && created.error
                  ? `Synchronisation Cloud inactive\u00a0: ${created.error}`
                  : "Synchronisation Cloud inactive\u00a0: le compte Cloud n'a pas pu être ouvert. Nouvel essai à la prochaine connexion.",
                { duration: 10000 }
              );
              return;
            }
            console.log("[Auth Desktop] Synchronisation Cloud différée (réseau) :", msg);
          }
        });
      } else {
        // Si le compte est verrouillé par le rate limiter (attaque brute-force), bloquer immédiatement sans repli Cloud
        if (localRes.error && localRes.error.includes("verrouillé")) {
          refuse(localRes.error);
          return;
        }

        // Synchronisation Cloud désactivée sur ce poste : pas de repli Cloud, l'échec local est définitif.
        const localRefusal = localRes.error && localRes.error !== "Identifiants invalides"
          ? toUserMessage(localRes.error, INVALID_CREDENTIALS)
          : INVALID_CREDENTIALS;
        if (!(await supabaseSession.ensureEnabled())) {
          refuse(localRefusal);
          return;
        }

        // 2. REPLI CLOUD : Si non trouvé en local, tenter l'authentification Supabase Cloud
        try {
          const { user, session: cloudSession } = await supabaseSession.login(cleanEmail, password);

          if (user) {
            // D-M6-1 (2026-12-06) : l'écran ne lit plus aucun rôle ni aucune organisation dans `user_metadata` ou
            // `app_metadata` (l'utilisateur modifie librement `user_metadata`). Le serveur vérifie le jeton, lit le
            // profil Cloud, normalise le rôle (lib/auth/cloudRole.ts) et refuse le Superadmin, un rôle inconnu et un
            // compte désactivé ; le rôle et l'organisation affichés sont ceux qu'il renvoie.
            loggedUser = {
              id: user.id,
              name: user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Utilisateur',
              email: user.email || cleanEmail,
              role: undefined,
              tenantId: undefined,
              force_password_change: 0,
            };

            // Correction F1 (ADR-0098) : le serveur vérifie ce jeton et lit lui-même le rôle et l'organisation
            // dans le profil Cloud.
            const syncRes = await syncSupabaseSession({
              accessToken: cloudSession?.access_token,
              id: loggedUser.id,
              email: loggedUser.email,
              name: loggedUser.name,
              password,
            });
            if (!syncRes.success) {
              await supabaseSession.logout();
              refuse(toUserMessage(syncRes.error, "Votre compte n'a pas pu être ouvert sur ce poste."));
              return;
            }

            loggedUser.role = syncRes.data.role;
            loggedUser.tenantId = syncRes.data.tenantId;
            if (syncRes.data?.force_password_change !== undefined) {
              loggedUser.force_password_change = syncRes.data.force_password_change;
            }
          }
        } catch (cloudErr: unknown) {
          console.warn("[Auth Desktop] Échec connexion locale et cloud:", cloudErr);
          refuse(localRefusal);
          return;
        }
      }

      if (loggedUser) {
        setIsRedirecting(true);
        if (rememberMe) rememberAccount({ identifier: cleanEmail, name: loggedUser.name || cleanEmail, role: loggedUser.role });
        else forgetAccount(cleanEmail);

        if (loggedUser.force_password_change) {
          toast.info("Choisissez votre mot de passe personnel pour continuer.");
        } else {
          toast.success("Bienvenue dans Facturier");
        }
        setUser(loggedUser);

        // Transition fluide vers le tableau de bord
        router.push("/");

        // Filet de sécurité si la navigation client n'aboutit pas. À 1,2 s, il
        // interrompait une navigation encore en cours (compilation de "/" en dev,
        // poste lent) et rechargeait toute l'application : double chargement.
        setTimeout(() => {
          if (typeof window !== "undefined" && window.location.pathname !== "/") {
            window.location.href = "/";
          }
        }, LOGIN_NAVIGATION_FALLBACK_MS);
        return;
      }
    } catch (err: unknown) {
      if (err instanceof Error) {
        if (err.message.includes("not found on the server") || err.message.includes("failed-to-find-server-action")) {
          toast.info("Facturier vient d'être mis à jour. La page s'actualise…", { duration: 2500 });
          setTimeout(() => {
            window.location.reload();
          }, 500);
          return;
        }
        console.error("[Auth Desktop] Connexion interrompue :", err);
      }
      loggedUser = null;
      setIsRedirecting(false);
      fail("La connexion n'a pas abouti. Vérifiez que l'application est bien démarrée, puis réessayez.");
    } finally {
      if (!loggedUser) {
        setIsSubmitting(false);
      }
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    const email = username.trim();
    if (!isValidEmail(email)) {
      fail(email ? EMAIL_ERROR : "Saisissez votre adresse e-mail.");
      document.getElementById("username")?.focus();
      return;
    }
    setMessage(null);
    setIsSubmitting(true);
    try {
      // Réinitialisation par e-mail = service Cloud : indisponible si la synchronisation Cloud est désactivée.
      if (!(await supabaseSession.ensureEnabled())) {
        setMessage({
          tone: "info",
          text: "L'envoi d'un lien passe par le Cloud, désactivé sur ce poste. Demandez à un administrateur de l'entreprise de réinitialiser votre mot de passe.",
        });
        return;
      }
      const { error } = await supabaseSession.client.auth.resetPasswordForEmail(email);
      if (error) throw error;
      setIsForgotPassword(false);
      setMessage({ tone: "info", text: "Si ce compte existe, un e-mail contenant un lien de réinitialisation vient d'être envoyé." });
    } catch (err: unknown) {
      // Les messages du service sont en anglais : on explique, on ne les recopie pas.
      console.warn("[Auth Desktop] Réinitialisation refusée :", err);
      const tooMany = (err as { status?: number } | null)?.status === 429;
      fail(
        tooMany
          ? "Trop de demandes rapprochées. Patientez quelques minutes avant de réessayer."
          : "Le lien n'a pas pu être envoyé. Vérifiez votre connexion internet, puis réessayez."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const busy = isSubmitting || isRedirecting;

  return (
    <AuthScene
      aside={
        <>
          <BrandLogo className="gap-3.5 text-[32px]" markClassName="size-[46px]" seal="#14308f" />
          <p className="mt-[clamp(24px,8vh,74px)] max-w-[9.6em] text-[clamp(40px,5vw,70px)] leading-[1.02] font-bold tracking-[-0.04em] text-balance">
            Devis, factures et&nbsp;avoirs
          </p>
          <p className="mt-5 max-w-[19em] text-xl leading-snug text-[#dce6ff]">Gérez votre activité, même sans connexion Internet.</p>
          <p className="mt-auto flex max-w-[288px] items-center gap-3.5 text-sm text-[#dce6ff]">
            <span aria-hidden="true" className="glass inline-flex size-11 shrink-0 items-center justify-center rounded-[13px]">
              <ShieldCheck className="size-[22px]" />
            </span>
            Vos données restent enregistrées sur cet ordinateur.
          </p>
        </>
      }
      illustration={
        <Illustration
          name="facture"
          className="absolute right-[512px] -bottom-[34px] hidden h-auto w-[clamp(400px,38vw,640px)] animate-in drop-shadow-[0_40px_34px_rgba(2,8,36,.55)] duration-900 ease-out fade-in-0 slide-in-from-bottom-9 slide-in-from-left-6 spin-in-[-5deg] motion-reduce:animate-none min-[66rem]:block [@media(max-height:719px)]:hidden"
        />
      }
    >
      <div className="flex min-h-full flex-col px-[clamp(20px,4.2vw,60px)] pt-5 pb-6 [--champ:56px] [@media(max-height:719px)]:pt-4 [@media(max-height:719px)]:pb-4 [@media(max-height:719px)]:[--champ:48px]">
        <div className="flex min-h-10 items-center gap-3">
          <BrandLogo className="min-[66rem]:hidden" seal="var(--card)" />
          <div className="ml-auto flex items-center gap-3">
            <UpdateButton />
            <ThemeToggle />
          </div>
        </div>

        <div className="my-auto py-5 [@media(max-height:719px)]:py-3">
          <h1 className="text-[40px] leading-[1.1] font-bold tracking-[-0.035em] text-balance [@media(max-height:719px)]:text-3xl">
            {isForgotPassword ? "Mot de passe oublié" : "Bienvenue"}
          </h1>
          <p className="pt-2 pb-7 text-lg text-pretty text-muted-foreground [@media(max-height:719px)]:pt-1 [@media(max-height:719px)]:pb-4 [@media(max-height:719px)]:text-base">
            {isForgotPassword ? "Un lien par e-mail vous permet d'en choisir un nouveau." : "Connectez-vous à votre espace de travail."}
          </p>

          <form
            onSubmit={isForgotPassword ? handleForgotPassword : handleLogin}
            noValidate
            className="flex flex-col gap-[18px] [@media(max-height:719px)]:gap-3.5"
          >
            {message && (
              <div id="login-message" role={message.tone === "error" ? "alert" : "status"}>
                <DetailsNote icon={message.tone === "error" ? CircleAlert : Info} tone={message.tone === "error" ? "corail" : "royal"}>
                  {message.text}
                </DetailsNote>
              </div>
            )}

            {account && !isForgotPassword ? (
              <AccountField
                accounts={accounts}
                selected={account}
                disabled={busy}
                onSelect={chooseAccount}
                onOther={typeAccount}
                onForget={handleForget}
                onChosen={focusNextField}
              />
            ) : (
              <div className="space-y-2">
                <Label htmlFor="username">{isForgotPassword ? "E-mail" : "E-mail ou identifiant"}</Label>
                <FieldWithIcon icon={Mail}>
                  <Input
                    id="username"
                    type="text"
                    inputMode="email"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    aria-describedby={message ? "login-message" : undefined}
                    className={FIELD_CLASS}
                    required
                    disabled={busy}
                  />
                  {accounts.length > 0 && !isForgotPassword && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      title="Revenir aux comptes de ce poste"
                      disabled={busy}
                      onClick={() => {
                        chooseAccount(accounts[0]);
                        focusNextField();
                      }}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2"
                    >
                      <Users />
                      <span className="sr-only">Revenir aux comptes de ce poste</span>
                    </Button>
                  )}
                </FieldWithIcon>
              </div>
            )}

            {!isForgotPassword && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="password">Mot de passe</Label>
                  <FieldWithIcon icon={LockKeyhole}>
                    <PasswordInput
                      ref={passwordRef}
                      id="password"
                      autoComplete="current-password"
                      placeholder="Votre mot de passe"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      aria-describedby={message ? "login-message" : undefined}
                      className={FIELD_CLASS}
                      required
                      disabled={busy}
                    />
                  </FieldWithIcon>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <div className="flex items-center gap-3">
                    <Checkbox id="remember-me" checked={rememberMe} onCheckedChange={(checked) => setRememberMe(checked === true)} disabled={busy} />
                    <Label htmlFor="remember-me" className="min-h-9 cursor-pointer font-normal">
                      Retenir mon identifiant
                    </Label>
                  </div>
                  <ForgotPassword disabled={busy} onUseEmail={() => switchMode(true)} />
                </div>
              </>
            )}

            <Button type="submit" size="lg" className="h-(--champ) w-full rounded-[15px] text-lg" disabled={busy}>
              {busy ? <Loader2 className="size-5 animate-spin" /> : isForgotPassword ? <Mail className="size-5" /> : <LogIn className="size-5" />}
              {isRedirecting
                ? "Ouverture de votre espace…"
                : isSubmitting
                  ? isForgotPassword ? "Envoi…" : "Connexion…"
                  : isForgotPassword ? "Recevoir un lien" : "Se connecter"}
            </Button>
            {isForgotPassword && (
              <Button type="button" variant="ghost" onClick={() => switchMode(false)} disabled={busy}>
                Retour à la connexion
              </Button>
            )}
          </form>
        </div>

        <LocalSpace className="self-center rounded-full px-5" />
      </div>
    </AuthScene>
  );
}

const FIELD_CLASS = "h-(--champ) rounded-[15px] pl-[50px] text-base";

/** Champ avec son icône à gauche. */
function FieldWithIcon({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <div className="relative">
      {children}
      <Icon className="pointer-events-none absolute top-1/2 left-4 z-10 size-[21px] -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}
