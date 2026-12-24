"use client";

import { loginUser, syncSupabaseSession } from "@/app/actions/auth.actions";
import { ensureCloudAccountAction } from "@/app/actions/sync.actions";
import { supabaseSession } from "@/lib/auth/supabaseSession";
import { getErrorMessage } from "@/lib/utils/action-error";
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useStore } from "@/lib/store";
import { Input } from "@workspace/ui/components/input";
import { Button } from "@workspace/ui/components/button";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import Image from "next/image";
import {
  Lock,
  Eye,
  EyeOff,
  Loader2,
  User,
  Building2,
  HelpCircle,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";

/** Délai avant rechargement complet si router.push("/") n'a pas abouti. */
const LOGIN_NAVIGATION_FALLBACK_MS = 8_000;

export default function LoginClient() {
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isRedirecting, setIsRedirecting] = React.useState(false);
  const [showPassword, setShowPassword] = React.useState(false);
  const [currentSlide, setCurrentSlide] = React.useState(0);
  const [rememberMe, setRememberMe] = React.useState(false);
  const [isForgotPassword, setIsForgotPassword] = React.useState(false);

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
    const savedUsername = localStorage.getItem("facturier_remembered_username");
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

      if (errorParam === "forbidden") {
        toast.error("Accès non autorisé");
      } else if (errorParam === "session_expired") {
        toast.error("Votre session a expiré");
      } else {
        toast.error("Une erreur est survenue");
      }
    }
  }, [searchParams]);

  // Données du carrousel
  const slides = React.useMemo(() => [
    {
      image: "/login-img-2.svg",
      title: "Gérez avec excellence",
      text: "La solution locale et conforme pour piloter vos factures en toute sérénité."
    },
    {
      image: "/login-img-3.svg",
      title: "Conformité Garantie",
      text: "Calcul strict des taxes locales (TVA, TPS) selon les normes en vigueur."
    },
    {
      image: "/login-img-4.svg",
      title: "Résilience Hors-Ligne",
      text: "Vos données restent accessibles et ultra-rapides, même sans connexion internet."
    }
  ], []);

  // Timer automatique du carrousel
  React.useEffect(() => {
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % slides.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [slides.length]);

  // Retour après une déconnexion automatique pour inactivité (mission 09, lot 1).
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("reason") === "idle") {
      toast.info("Votre session a été fermée après une période d'inactivité. Reconnectez-vous pour continuer.", { id: "idle-logout", duration: 8000 });
    }
  }, []);

  // Soumission du formulaire
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isRedirecting) return;
    setIsSubmitting(true);

    let loggedUser: any = null;
    const cleanEmail = username.trim();

    try {
      // 1. PRIORITÉ STRICTE LOCAL-FIRST (Vérification SQLite immédiate en <15ms)
      const localRes = await loginUser({ username: cleanEmail, password });
      if (localRes.success) {
        const localRole = (localRes.data.user.role || '').toLowerCase().trim();
        if (localRole === 'superadmin' || localRole === 'super_admin' || cleanEmail.toLowerCase().includes('superadmin')) {
          toast.error("Accès refusé : Le rôle Superadmin est réservé au Web Hub Cloud.");
          setIsSubmitting(false);
          return;
        }
        loggedUser = localRes.data.user;

        // Connexion Supabase asynchrone non-bloquante pour la synchronisation Cloud,
        // uniquement si la synchronisation Cloud est activée sur ce poste (réglage du 2026-11-23).
        // Audit 24/12 (D9) : un refus n'est plus seulement journalisé. Pour un administrateur sans compte Cloud
        // (synchronisation activée après le setup), le compte est créé puis la connexion Cloud est retentée ;
        // sinon l'utilisateur est prévenu que la synchronisation ne tournera pas.
        void supabaseSession.ensureEnabled().then(async (cloudEnabled) => {
          if (!cloudEnabled) return;
          try {
            await supabaseSession.login(cleanEmail, password);
          } catch (cloudErr: any) {
            const msg = String(cloudErr?.message || "");
            const invalidCredentials = /invalid login credentials|invalid_credentials/i.test(msg) || cloudErr?.status === 400;
            if (invalidCredentials) {
              const created = await ensureCloudAccountAction(password).catch(() => null);
              if (created?.success && created.data.status === "done") {
                try {
                  await supabaseSession.login(cleanEmail, password);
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
          toast.error(localRes.error, { duration: 6000 });
          setIsSubmitting(false);
          return;
        }

        // Synchronisation Cloud désactivée sur ce poste : pas de repli Cloud, l'échec local est définitif.
        if (!(await supabaseSession.ensureEnabled())) {
          toast.error(localRes.error || "Identifiants invalides (email ou mot de passe incorrect)");
          setIsSubmitting(false);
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
              toast.error(syncRes.error || "Erreur de synchronisation locale");
              setIsSubmitting(false);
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
          toast.error(localRes.error || "Identifiants invalides (email ou mot de passe incorrect)");
          setIsSubmitting(false);
          return;
        }
      }

      if (loggedUser) {
        setIsRedirecting(true);
        if (rememberMe) {
          localStorage.setItem("facturier_remembered_username", cleanEmail);
        } else {
          localStorage.removeItem("facturier_remembered_username");
        }

        if (loggedUser.force_password_change) {
          toast.warning("Veuillez définir votre nouveau mot de passe personnel pour continuer.");
        } else {
          toast.success("Connexion réussie. Bienvenue dans Facturier !");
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
        toast.error(`Erreur: ${err.message}`);
      } else {
        toast.error("Impossible de finaliser la connexion");
      }
    } finally {
      if (!loggedUser) {
        setIsSubmitting(false);
      }
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username) {
      toast.error("Veuillez saisir votre email");
      return;
    }
    setIsSubmitting(true);
    try {
      // Réinitialisation par e-mail = service Cloud : indisponible si la synchronisation Cloud est désactivée.
      if (!(await supabaseSession.ensureEnabled())) {
        toast.info("La réinitialisation par e-mail passe par le Cloud, désactivé sur ce poste. Demandez à un administrateur de réinitialiser votre mot de passe.", { duration: 7000 });
        return;
      }
      const { error } = await supabaseSession.client.auth.resetPasswordForEmail(username.trim());
      if (error) {
        toast.error(error.message);
      } else {
        toast.success("Si ce compte existe, un email de réinitialisation vous a été envoyé.");
        setIsForgotPassword(false);
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Erreur lors de la demande de réinitialisation"));
    } finally {
      setIsSubmitting(false);
    }
  };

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
                        src={slides[currentSlide].image} 
                        alt={slides[currentSlide].title} 
                        fill 
                        className="object-contain filter brightness-[1.1] contrast-[1.05]"
                        priority
                      />
                    </div>
                  </div>

                  {/* Textes du bas avec carrousel dynamique */}
                  <div className="mt-auto">
                    <h2 className="text-3xl font-bold text-primary-foreground mb-4 tracking-tight leading-tight">
                      {slides[currentSlide].title}
                    </h2>
                    <p className="text-primary-foreground/80 text-sm leading-relaxed max-w-md font-medium">
                      {slides[currentSlide].text}
                    </p>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Indicateurs Carrousel */}
            <div className="flex items-center gap-2 mt-12">
              {slides.map((_, index) => (
                <button
                  key={index}
                  onClick={() => setCurrentSlide(index)}
                  aria-label={`Slide ${index + 1}`}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    currentSlide === index ? "w-8 bg-primary-foreground" : "w-2 bg-primary-foreground/30 hover:bg-primary-foreground/50"
                  }`}
                />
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
          <div className="absolute top-6 right-6 z-20">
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
                {isForgotPassword ? "Réinitialisation du mot de passe" : "Bienvenue"}
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed font-medium">
                {isForgotPassword 
                  ? "Saisissez votre email. Les comptes locaux sont réinitialisés par votre administrateur." 
                  : "Connectez-vous à Facturier pour gérer votre activité."}
              </p>
            </div>

            {/* Formulaire */}
            <form onSubmit={isForgotPassword ? handleForgotPassword : handleLogin} className="space-y-6">
              
              <div className="space-y-4">
                {/* Notice d'information compte local vs cloud */}
                {isForgotPassword && (
                  <div className="p-3 bg-secondary/60 border border-border rounded-xl text-xs text-muted-foreground space-y-1.5 leading-relaxed">
                    <p className="font-semibold text-foreground flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-primary" /> Compte local d&apos;agence
                    </p>
                    <p>
                      Pour les comptes opérateurs locaux, demandez directement la réinitialisation de votre accès à l&apos;administrateur de l&apos;entreprise.
                    </p>
                    <p className="text-[11px] text-muted-foreground/80 pt-0.5">
                      Pour un compte Cloud synchronisé, un lien vous sera envoyé par email.
                    </p>
                  </div>
                )}

                {/* Champ Email */}
                <div className="space-y-2">
                  <label htmlFor="username" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                    Email
                  </label>
                  <Input
                    id="username"
                    type="email"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Saisir votre adresse email..."
                    className="bg-secondary border-border text-foreground"
                    required
                    disabled={isSubmitting || isRedirecting}
                  />
                </div>

                {/* Champ Mot de passe (Uniquement si pas en mode Mdp Oublié) */}
                {!isForgotPassword && (
                  <div className="space-y-2">
                    <label htmlFor="password" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                      Mot de passe
                    </label>
                    <div className="relative">
                      <Input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="bg-secondary border-border text-foreground pr-10"
                        required
                        disabled={isSubmitting || isRedirecting}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-0 top-0 h-full px-3 text-muted-foreground hover:text-foreground"
                        aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                        onClick={() => setShowPassword(!showPassword)}
                        disabled={isSubmitting || isRedirecting}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Options (Se souvenir de moi & Mdp Oublié) */}
              {!isForgotPassword && (
                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 cursor-pointer group">
                    <input 
                      type="checkbox" 
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      disabled={isSubmitting || isRedirecting}
                      className="w-4 h-4 rounded border-border text-primary focus:ring-primary cursor-pointer disabled:opacity-50"
                    />
                    <span className="text-xs text-muted-foreground font-medium select-none group-hover:text-foreground transition-colors">
                      Se souvenir de moi
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsForgotPassword(true)}
                    disabled={isSubmitting || isRedirecting}
                    className="text-xs font-bold text-primary hover:text-primary/80 transition-colors disabled:opacity-50"
                  >
                    Mot de passe oublié ?
                  </button>
                </div>
              )}

              {/* Actions */}
              <div className="pt-2 flex flex-col gap-3">
                <Button
                  type="submit"
                  className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-sm h-11"
                  disabled={isSubmitting || isRedirecting}
                >
                  {isRedirecting ? (
                    <><Loader2 className="w-4 h-4 animate-spin mr-2" /> Chargement de votre espace...</>
                  ) : isSubmitting ? (
                    <><Loader2 className="w-4 h-4 animate-spin mr-2" /> {isForgotPassword ? "Envoi..." : "Connexion..."}</>
                  ) : (
                    isForgotPassword ? "Réinitialiser le mot de passe" : "Se connecter"
                  )}
                </Button>

                {isForgotPassword && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full"
                    onClick={() => setIsForgotPassword(false)}
                    disabled={isSubmitting || isRedirecting}
                  >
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
