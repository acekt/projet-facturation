"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LogIn } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { AUTH_SUBMIT_CLASS, AuthError } from "@/components/auth/auth-screen";
import { TotpCodeField } from "@/components/auth/totp-code-field";
import { authErrorMessage, isServiceFailure } from "@/lib/auth/auth-errors";
import { createClient } from "@/utils/supabase/client";

const MAX_ATTEMPTS = 5;
const COOLDOWN_SECONDS = 60;

export function MfaVerifyForm() {
  const router = useRouter();
  const [supabase] = useState(createClient);

  const [code, setCode] = useState("");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "checking" | "done" | "failed">("loading");
  const [error, setError] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setTimeout(() => {
      if (cooldownSeconds === 1) setError(null);
      setCooldownSeconds(cooldownSeconds - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [cooldownSeconds]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error: factorsError } = await supabase.auth.mfa.listFactors().catch((err) => ({ data: null, error: err }));
      if (cancelled) return;
      if (factorsError) {
        setError(authErrorMessage(factorsError));
        setStatus("failed");
        return;
      }
      const factor = data?.totp.find((f: { status: string }) => f.status === "verified");
      if (!factor) {
        router.replace("/mfa/enroll");
        return;
      }
      setFactorId(factor.id);
      setStatus("ready");
    })();
    return () => {
      cancelled = true;
    };
  }, [router, supabase, attempt]);

  // Page gardée cachée par Next.js après la navigation : ni code ni état « en cours » n'y restent (ADR-0106).
  useLayoutEffect(
    () => () => {
      setCode("");
      setError(null);
      setStatus("loading");
    },
    []
  );

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (status !== "ready" || cooldownSeconds > 0 || !factorId || code.length < 6) return;
    setStatus("checking");
    setError(null);
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId, code }).catch((err) => ({ error: err }));

    if (!verifyError) {
      // Le bouton reste occupé jusqu'à l'ouverture du Hub : il redevenait actif et pouvait renvoyer un code déjà utilisé.
      setStatus("done");
      router.replace("/admin");
      router.refresh();
      return;
    }

    setCode("");
    setStatus("ready");
    // Une panne du service n'est pas une erreur de saisie : elle ne compte pas parmi les tentatives.
    if (isServiceFailure(verifyError) || !["mfa_verification_failed", "mfa_challenge_expired"].includes(verifyError.code ?? "")) {
      setError(authErrorMessage(verifyError));
      return;
    }
    const failed = failedAttempts + 1;
    if (failed >= MAX_ATTEMPTS) {
      setFailedAttempts(0);
      setCooldownSeconds(COOLDOWN_SECONDS);
      setError("Trop de codes incorrects. Patientez une minute, puis saisissez le code affiché à ce moment-là.");
      return;
    }
    setFailedAttempts(failed);
    const left = MAX_ATTEMPTS - failed;
    setError(`${authErrorMessage(verifyError)} Il reste ${left} ${left > 1 ? "tentatives" : "tentative"} avant une pause d'une minute.`);
  };

  if (status === "loading") {
    return (
      <div role="status" className="flex items-center justify-center gap-2.5 py-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Chargement…
      </div>
    );
  }

  if (status === "failed") {
    return (
      <div className="space-y-3">
        <AuthError>{error}</AuthError>
        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={() => {
            setError(null);
            setStatus("loading");
            setAttempt((n) => n + 1);
          }}
        >
          Réessayer
        </Button>
      </div>
    );
  }

  const busy = status === "checking" || status === "done";
  return (
    <form onSubmit={verify} className="space-y-[18px]">
      <TotpCodeField
        id="totp-code"
        label="Code à 6 chiffres"
        value={code}
        onChange={setCode}
        disabled={busy || cooldownSeconds > 0}
        invalid={!!error}
        errorId="totp-error"
        autoFocus
      />
      {error && <AuthError id="totp-error">{error}</AuthError>}
      <Button type="submit" disabled={busy || code.length < 6 || cooldownSeconds > 0} aria-busy={busy} size="lg" className={AUTH_SUBMIT_CLASS}>
        {busy ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <LogIn className="size-5" aria-hidden="true" />}
        {cooldownSeconds > 0 ? `Patientez ${cooldownSeconds} s` : status === "done" ? "Ouverture du Hub…" : status === "checking" ? "Vérification…" : "Ouvrir le Hub"}
      </Button>
    </form>
  );
}
