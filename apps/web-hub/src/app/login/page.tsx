import type { Metadata } from "next";
import { AuthScreen } from "@/components/auth/auth-screen";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion" };

export const instant = false;

/**
 * L'adresse acceptait `?message=…` et affichait ce texte dans la page de connexion : un lien piégé pouvait y écrire
 * n'importe quelle consigne. Aucun écran du Hub ne s'en servait ; les messages viennent maintenant du formulaire seul.
 */
export default function LoginPage() {
  return (
    <AuthScreen title="Bienvenue" description="Connectez-vous à la console, réservée aux super-administrateurs.">
      <LoginForm />
    </AuthScreen>
  );
}
