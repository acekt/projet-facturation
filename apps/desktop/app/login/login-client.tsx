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
import { Input } from "@workspace/ui/components/input";
import { Button } from "@workspace/ui/components/button";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { Label } from "@workspace/ui/components/label";
import { toast } from "sonner";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import Image from "next/image";
import { CircleAlert, Loader2, User } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { UpdateButton } from "@/components/layout/update-button";

/** Délai avant rechargement complet si router.push("/") n'a pas abouti. */
const LOGIN_NAVIGATION_FALLBACK_MS = 8_000;

const REMEMBERED_USERNAME_KEY = "facturier_remembered_username";
const INVALID_CREDENTIALS = "E-mail, identifiant ou mot de passe incorrect.";

const REDIRECT_ERRORS: Record<string, string> = {
  forbidden: "Ce compte n'a pas accès à cette application.",
  session_expired: "Votre session a expiré. Reconnectez-vous pour continuer.",
};

/** Message à garder sous les yeux tant que la personne n'a pas corrigé : une notification disparaît trop vite. */
type FormMessage = { tone: "error" | "info"; text: string };

const SLIDES = [
  {
    image: "/login-img-2.svg",
    title: "Devis, factures et avoirs",
    text: "Créez vos documents, suivez les règlements et relancez vos clients au même endroit.",
  },
  {
    image: "/login-img-3.svg",
    title: "Taxes calculées pour vous",
    text: "CSS, TPS et TVA sont appliquées selon les taux enregistrés dans vos paramètres.",
  },
  {
    image: "/login-img-4.svg",
    title: "Même sans connexion",
    text: "Vos données sont enregistrées sur ce poste : vous travaillez aussi sans internet.",
  },
];

export default function LoginClient() {
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isRedirecting, setIsRedirecting] = React.useState(false);
  const [currentSlide, setCurrentSlide] = React.useState(0);
  const [rememberMe, setRememberMe] = React.useState(false);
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
  const reduceMotion = useReducedMotion();

  const fail = (text: string) => setMessage({ tone: "error", text });
  const typedIdentifierRef = React.useRef("");
  const switchMode = (forgot: boolean) => {
    // Un identifiant (« h.ondo ») n'est pas une adresse : il n'est pas recopié dans le champ E-mail,
    // et il est rendu au retour.
    if (forgot) {
      typedIdentifierRef.current = username;
      if (!isValidEmail(username.trim())) setUsername("");
    } else if (!username.trim()) {
      setUsername(typedIdentifierRef.current);
    }
    setIsForgotPassword(forgot);
    setMessage(null);
  };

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

  // Charger le nom d'utilisateur mémorisé au démarrage
  React.useEffect(() => {
    window.electron?.reportAppReady?.();
    const savedUsername = localStorage.getItem(REMEMBERED_USERNAME_KEY);
    if (savedUsername) {
      setUsername(savedUsername);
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

  // Timer automatique du carrousel
  React.useEffect(() => {
    // Un défilement automatique gêne les personnes qui ont demandé moins d'animations à leur système.
    if (reduceMotion) return;
    // Repart de zéro à chaque changement : une image choisie à la main reste affichée tout son temps.
    const timer = setTimeout(() => setCurrentSlide((prev) => (prev + 1) % SLIDES.length), 6000);
    return () => clearTimeout(timer);
  }, [currentSlide, reduceMotion]);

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
          refuse("Ce compte gère la plateforme : connectez-vous au Hub, pas à cette application.");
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
                  toast.success("Compte Cloud créé : la synchronisation de ce poste est active.");
                  return;
                } catch {
                  // Repli sur l'avertissement ci-dessous
                }
              }
              toast.warning(
                created && !created.success && created.error
                  ? `Synchronisation Cloud inactive : ${created.error}`
                  : "Synchronisation Cloud inactive : le compte Cloud n'a pas pu être ouvert. Nouvel essai à la prochaine connexion.",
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
        if (rememberMe) {
          localStorage.setItem(REMEMBERED_USERNAME_KEY, cleanEmail);
        } else {
          localStorage.removeItem(REMEMBERED_USERNAME_KEY);
        }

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
          toast.info("Mise à jour du serveur détectée. Actualisation en cours...", { duration: 2500 });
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
    <div className="h-screen w-screen overflow-hidden flex bg-background transition-colors duration-300">
      {/* Container Principal : Plein écran sans bordures */}
      <div className="w-full h-full flex flex-col md:flex-row">
        
        {/* ========================================================================= */}
        {/* COLONNE GAUCHE (ILLUSTRATION) */}
        {/* ========================================================================= */}
        <div className="hidden md:flex flex-col relative w-[45%] h-full bg-primary overflow-hidden p-10 justify-between">
          
          {/* Logo et titre du haut */}
          <div className="relative z-10">
            <div className="flex items-center gap-2 mb-12">
              <div className="relative w-12 h-12 bg-white rounded-lg shadow-md overflow-hidden">
                <Image src="/logo.png" alt="Logo Facturier" fill className="object-contain p-1" />
              </div>
              <span className="text-primary-foreground font-bold text-xl tracking-tight">Facturier</span>
            </div>
            
            {/* Zone Centrale de l'Image (Carrousel) */}
            <div className="relative h-[480px]">
              <AnimatePresence mode="wait">
                <motion.div 
                  key={currentSlide}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.5, ease: "easeOut" }}
                  className="absolute inset-0 flex flex-col h-full"
                >
                  <div className="flex-1 flex items-center justify-center mb-8 relative">
                    <div className="absolute inset-0 bg-primary-foreground/5 rounded-3xl blur-2xl" />
                    <div className="relative w-[340px] h-[340px] drop-shadow-2xl">
                      <Image 
                        src={SLIDES[currentSlide].image} 
                        alt={SLIDES[currentSlide].title} 
                        fill 
                        className="object-contain filter brightness-[1.1] contrast-[1.05]"
                        priority
                      />
                    </div>
                  </div>

                  {/* Textes du bas avec carrousel dynamique */}
                  <div className="mt-auto">
                    <h2 className="text-3xl font-bold text-primary-foreground mb-4 tracking-tight leading-tight">
                      {SLIDES[currentSlide].title}
                    </h2>
                    <p className="text-primary-foreground/80 text-sm leading-relaxed max-w-md font-medium">
                      {SLIDES[currentSlide].text}
                    </p>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Indicateurs Carrousel */}
            <div className="flex items-center gap-2 mt-12">
              {SLIDES.map((slide, index) => (
                <button
                  key={index}
                  onClick={() => setCurrentSlide(index)}
                  type="button"
                  aria-label={`Afficher « ${slide.title} »`}
                  aria-current={currentSlide === index ? "true" : undefined}
                  className="py-2 rounded-full cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground"
                >
                  <span
                    className={`block h-1.5 rounded-full transition-all duration-300 ${
                      currentSlide === index ? "w-8 bg-primary-foreground" : "w-2 bg-primary-foreground/30 hover:bg-primary-foreground/50"
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Décoration d'arrière-plan abstraite */}
          <div className="absolute top-0 right-0 w-[800px] h-[800px] bg-primary-foreground/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/3 pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-[600px] h-[600px] bg-primary-foreground/10 rounded-full blur-3xl translate-y-1/3 -translate-x-1/4 pointer-events-none" />
        </div>

        {/* ========================================================================= */}
        {/* COLONNE DROITE (BLANCHE) : FORMULAIRE */}
        {/* ========================================================================= */}
        <div className="flex-1 flex flex-col justify-center items-center p-8 sm:p-12 md:p-16 relative bg-background overflow-y-auto">
          {/* Sélecteur de thème discret */}
          <div className="absolute top-6 right-6 z-20 flex items-center gap-3">
            <UpdateButton />
            <ThemeToggle />
          </div>
          
          <div className="w-full max-w-[380px] space-y-10 my-auto">
            
            {/* Logo & Titre */}
            <div className="text-center space-y-2 mb-8">
              <div className="flex justify-center mb-6">
                <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center ring-4 ring-background shadow-sm">
                  <User className="w-8 h-8 text-primary" />
                </div>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
                {isForgotPassword ? "Mot de passe oublié" : "Bienvenue"}
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {isForgotPassword
                  ? "Demandez à un administrateur de l'entreprise de réinitialiser votre mot de passe. Si votre compte est aussi ouvert sur le Cloud, vous pouvez recevoir un lien par e-mail."
                  : "Connectez-vous à Facturier pour gérer votre activité."}
              </p>
            </div>

            <form onSubmit={isForgotPassword ? handleForgotPassword : handleLogin} noValidate className="space-y-6">
              {message && (
                <div
                  id="login-message"
                  role={message.tone === "error" ? "alert" : "status"}
                  className={
                    message.tone === "error"
                      ? "flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
                      : "flex items-start gap-2 rounded-lg border border-border bg-secondary/60 p-3 text-sm text-foreground"
                  }
                >
                  <CircleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{message.text}</span>
                </div>
              )}

              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="username" className="text-muted-foreground">{isForgotPassword ? "E-mail" : "E-mail ou identifiant"}</Label>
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
                    className="bg-secondary border-border text-foreground"
                    required
                    disabled={busy}
                  />
                </div>

                {!isForgotPassword && (
                  <div className="space-y-2">
                    <Label htmlFor="password" className="text-muted-foreground">Mot de passe</Label>
                    <PasswordInput
                      ref={passwordRef}
                      id="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      aria-describedby={message ? "login-message" : undefined}
                      className="bg-secondary border-border text-foreground"
                      required
                      disabled={busy}
                    />
                  </div>
                )}
              </div>

              {!isForgotPassword && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="remember-me"
                      checked={rememberMe}
                      onCheckedChange={(checked) => setRememberMe(checked === true)}
                      disabled={busy}
                    />
                    <Label htmlFor="remember-me" className="text-sm font-normal text-muted-foreground cursor-pointer">
                      Retenir mon identifiant
                    </Label>
                  </div>
                  <Button
                    type="button"
                    variant="link"
                    onClick={() => switchMode(true)}
                    disabled={busy}
                    className="h-auto p-0 text-sm"
                  >
                    Mot de passe oublié ?
                  </Button>
                </div>
              )}

              <div className="pt-2 flex flex-col gap-3">
                <Button type="submit" className="w-full h-11 font-semibold" disabled={busy}>
                  {busy && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
                  {isRedirecting
                    ? "Ouverture de votre espace…"
                    : isSubmitting
                      ? isForgotPassword ? "Envoi…" : "Connexion…"
                      : isForgotPassword ? "Recevoir un lien" : "Se connecter"}
                </Button>

                {isForgotPassword && (
                  <Button type="button" variant="ghost" className="w-full" onClick={() => switchMode(false)} disabled={busy}>
                    Retour à la connexion
                  </Button>
                )}
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
