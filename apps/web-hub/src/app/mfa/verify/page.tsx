import type { Metadata } from "next";
import { AuthScreen } from "@/components/auth/auth-screen";
import { SignOutButton } from "../sign-out-button";
import { MfaVerifyForm } from "./verify-form";

export const metadata: Metadata = { title: "Double facteur" };

export default function MfaVerifyPage() {
  return (
    <AuthScreen
      title="Double facteur"
      description="Saisissez le code affiché par votre application d'authentification, Google Authenticator par exemple."
      footer={
        <>
          {/* « Configurer un nouvel appareil » menait à une page qui renvoyait ici : un double facteur déjà actif ne se
              remplace pas sans l'avoir saisi. */}
          <p className="max-w-[26em]">
            Téléphone perdu ou changé&nbsp;? Demandez à la personne qui administre le projet Supabase de supprimer votre double facteur&nbsp;;
            vous en activerez un nouveau à la connexion suivante.
          </p>
          <SignOutButton>Changer de compte</SignOutButton>
        </>
      }
    >
      <MfaVerifyForm />
    </AuthScreen>
  );
}
