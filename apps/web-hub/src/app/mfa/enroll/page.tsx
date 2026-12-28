import type { Metadata } from "next";
import { AuthScreen } from "@/components/auth/auth-screen";
import { SignOutButton } from "../sign-out-button";
import { MfaEnrollForm } from "./enroll-form";

export const metadata: Metadata = { title: "Activer le double facteur" };

export default function MfaEnrollPage() {
  return (
    <AuthScreen
      title="Activer le double facteur"
      description="Le Hub demande un code temporaire à chaque connexion, en plus du mot de passe. L'activation se fait une seule fois."
      footer={<SignOutButton>Annuler et revenir à la connexion</SignOutButton>}
    >
      <MfaEnrollForm />
    </AuthScreen>
  );
}
