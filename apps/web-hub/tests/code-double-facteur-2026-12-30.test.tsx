// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Écran du code temporaire (ADR-0109) : après un refus, on ressaisit tout de suite, sans recliquer dans le champ. */
const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const mfa = vi.hoisted(() => ({ listFactors: vi.fn(), challengeAndVerify: vi.fn() }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: { mfa } }) }));

import { MfaVerifyForm } from "@/app/mfa/verify/verify-form";

const refused = { error: { code: "mfa_verification_failed", message: "Invalid TOTP code entered", status: 422 } };
const field = () => screen.getByLabelText<HTMLInputElement>("Code à 6 chiffres");
const type = async (code: string) => {
  await userEvent.type(field(), `${code}{Enter}`);
};

beforeEach(() => {
  mfa.listFactors.mockResolvedValue({ data: { totp: [{ id: "f1", status: "verified" }] }, error: null });
  mfa.challengeAndVerify.mockResolvedValue(refused);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Code du double facteur", () => {
  it("un code refusé dit combien d'essais restent, vide le champ et y remet le curseur", async () => {
    render(<MfaVerifyForm />);
    await screen.findByLabelText("Code à 6 chiffres");
    await type("123456");
    expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: "f1", code: "123456" });
    expect((await screen.findByRole("alert")).textContent).toContain("Il reste 4 tentatives");
    expect(field().value).toBe("");
    await waitFor(() => expect(document.activeElement).toBe(field()));
  });

  it("cinq refus bloquent la saisie une minute ; une panne du service ne compte pas", async () => {
    render(<MfaVerifyForm />);
    await screen.findByLabelText("Code à 6 chiffres");
    mfa.challengeAndVerify.mockResolvedValueOnce({ error: { name: "AuthRetryableFetchError", message: "fetch failed", status: 0 } });
    await type("111111");
    expect((await screen.findByRole("alert")).textContent).not.toContain("tentative");
    for (let i = 0; i < 5; i++) {
      await waitFor(() => expect(field().disabled).toBe(false));
      await type("222222");
    }
    expect((await screen.findByRole("alert")).textContent).toContain("Trop de codes incorrects");
    expect(field().disabled).toBe(true);
    expect(screen.getByRole("button", { name: /Patientez \d+ s/ })).toBeTruthy();
  });

  it("un code accepté ouvre le Hub", async () => {
    mfa.challengeAndVerify.mockResolvedValue({ error: null });
    render(<MfaVerifyForm />);
    await screen.findByLabelText("Code à 6 chiffres");
    await type("654321");
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/admin"));
  });
});
