"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { AUTH_SUBMIT_CLASS, AuthError } from "@/components/auth/auth-screen";
import { TotpCodeField } from "@/components/auth/totp-code-field";
import { authErrorMessage } from "@/lib/auth/auth-errors";
import { createClient } from "@/utils/supabase/client";

function Step({ number, children }: { number: number; children: string }) {
  return (
    <h2 className="flex items-center gap-3 text-base font-bold tracking-[-0.01em]">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground tabular-nums">{number}</span>
      {children}
    </h2>
  );
}

export function MfaEnrollForm() {
  const router = useRouter();
  const [supabase] = useState(createClient);

  const [factor, setFactor] = useState<{ id: string; qrCode: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "checking" | "done" | "failed">("loading");
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Audit 24/12 (H3) : l'effet s'exécutait deux fois (double montage, rechargement) et chaque passage créait un
  // facteur ; le second échouait (500), puis chaque visite suivante renvoyait 422 « mfa_factor_name_conflict »
  // car les facteurs non vérifiés n'étaient jamais supprimés et le nom ne changeait qu'une fois par jour.
  const enrollStartedRef = useRef(false);

  const startEnrollment = async () => {
    setStatus("loading");
    setError(null);
    try {
      const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
      if (listError) throw listError;
      if (factors.totp.some((f) => f.status === "verified")) {
        // Un facteur est déjà vérifié : il faut le saisir, pas en créer un autre.
        router.replace("/mfa/verify");
        return;
      }
      for (const stale of factors.all.filter((f) => f.factor_type === "totp" && f.status === "unverified")) {
        await supabase.auth.mfa.unenroll({ factorId: stale.id });
      }

      const { data, error: enrollError } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `Superadmin-${new Date().toISOString().replace(/[:.]/g, "-")}`,
        issuer: "Facturier Hub",
      });
      if (enrollError) throw enrollError;
      setFactor({ id: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
      setStatus("ready");
    } catch (err) {
      // Le formulaire s'affichait quand même, vide et sans clé à scanner.
      setError(authErrorMessage(err as Error));
      setStatus("failed");
    }
  };

  useEffect(() => {
    if (enrollStartedRef.current) return;
    enrollStartedRef.current = true;
    void startEnrollment();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copySecret = async () => {
    if (!factor) return;
    try {
      await navigator.clipboard.writeText(factor.secret);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied(null), 3000);
  };

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (status !== "ready" || !factor || code.length < 6) return;
    setStatus("checking");
    setError(null);
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code }).catch((err) => ({ error: err }));
    if (verifyError) {
      setCode("");
      setStatus("ready");
      setError(
        verifyError.code === "mfa_verification_failed"
          ? "Code incorrect. Vérifiez que l'heure du téléphone est réglée automatiquement, puis saisissez le code affiché maintenant."
          : authErrorMessage(verifyError)
      );
      return;
    }
    // La clé secrète ne reste pas dans la page, que Next.js garde cachée après la navigation (ADR-0106).
    setFactor(null);
    setCode("");
    setStatus("done");
    router.replace("/admin");
    router.refresh();
  };

  if (status === "loading" || status === "done") {
    return (
      <div role="status" className="flex items-center justify-center gap-2.5 py-10 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        {status === "done" ? "Double facteur activé. Ouverture du Hub…" : "Préparation de la clé…"}
      </div>
    );
  }

  if (status === "failed" || !factor) {
    return (
      <div className="space-y-3">
        <AuthError>{error}</AuthError>
        <Button type="button" variant="outline" className="w-full" onClick={() => void startEnrollment()}>
          Réessayer
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3.5">
        <Step number={1}>Scannez ce code avec votre application d&apos;authentification</Step>
        <div className="mx-auto w-fit rounded-2xl border border-border bg-white p-3">
          {/* Image SVG fournie par Supabase Auth */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={factor.qrCode} alt="Code QR à scanner avec l'application d'authentification" className="size-44" />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>Ou saisissez cette clé à la main</span>
            <Button type="button" variant="ghost" size="sm" className="text-primary" onClick={copySecret}>
              {copied === "yes" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              <span aria-live="polite">{copied === "yes" ? "Copiée" : copied === "failed" ? "Copie impossible" : "Copier"}</span>
            </Button>
          </div>
          <p className="rounded-xl bg-surface-sunken p-3 text-center font-code text-sm break-all select-all">{factor.secret}</p>
        </div>
      </div>

      <form onSubmit={confirm} className="space-y-3.5 border-t border-border pt-5">
        <Step number={2}>Saisissez le code affiché par l&apos;application</Step>
        <TotpCodeField
          id="enroll-code"
          label="Code à 6 chiffres"
          value={code}
          onChange={setCode}
          disabled={status === "checking"}
          invalid={!!error}
          errorId="enroll-error"
        />
        {error && <AuthError id="enroll-error">{error}</AuthError>}
        <Button type="submit" disabled={status === "checking" || code.length < 6} aria-busy={status === "checking"} size="lg" className={AUTH_SUBMIT_CLASS}>
          {status === "checking" ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <ShieldCheck className="size-5" aria-hidden="true" />}
          {status === "checking" ? "Activation…" : "Activer et ouvrir le Hub"}
        </Button>
      </form>
    </div>
  );
}
