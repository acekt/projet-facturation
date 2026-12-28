import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// Mission 04D (C4) : contrôle d'accès du proxy/middleware du Hub.
// Le client Supabase est simulé ; le statut plateforme vient de la RPC
// `platform_admin_status()` (none | mfa_required | active).
const mockGetUser = vi.fn();
const mockGetAAL = vi.fn();
const mockRpc = vi.fn();

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(() => ({
    auth: {
      getUser: mockGetUser,
      mfa: { getAuthenticatorAssuranceLevel: mockGetAAL },
    },
    rpc: mockRpc,
  })),
}));

import { updateSession } from "@/utils/supabase/middleware";

const BASE = "https://hub.facturier.test";

async function run(path: string) {
  const res = await updateSession(new NextRequest(`${BASE}${path}`));
  const location = res.headers.get("location");
  return {
    status: res.status,
    redirectPath: location ? new URL(location).pathname : null,
    redirectSearch: location ? new URL(location).search : null,
  };
}

function loggedIn() {
  mockGetUser.mockResolvedValue({ data: { user: { id: "u-1", email: "u@exemple.test" } } });
}

describe("C4 — middleware du Hub : accès réservé aux administrateurs plateforme", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "cle-anon-de-test";
    mockGetUser.mockResolvedValue({ data: { user: null } });
    mockRpc.mockResolvedValue({ data: "none", error: null });
    mockGetAAL.mockResolvedValue({ data: { currentLevel: "aal2", nextLevel: "aal2" } });
  });

  it("1. Visiteur non connecté sur une page protégée -> /login", async () => {
    const r = await run("/admin");
    expect(r.redirectPath).toBe("/login");
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("2. Utilisateur authentifié non administrateur -> /forbidden", async () => {
    loggedIn();
    mockRpc.mockResolvedValue({ data: "none", error: null });
    const r = await run("/admin/tenants");
    expect(r.redirectPath).toBe("/forbidden");
    expect(r.redirectSearch).toBe("");
    expect(mockRpc).toHaveBeenCalledWith("platform_admin_status");
  });

  it("3. Échec de la RPC de statut -> /forbidden (fermeture par défaut)", async () => {
    loggedIn();
    mockRpc.mockResolvedValue({ data: null, error: { message: "function not found" } });
    const r = await run("/admin");
    expect(r.redirectPath).toBe("/forbidden");
    // Accès fermé, mais l'écran parle d'une panne et non d'un compte refusé.
    expect(r.redirectSearch).toBe("?cause=verification");
  });

  it("4. Réponse inattendue de la RPC (ex. 'superadmin') -> /forbidden", async () => {
    loggedIn();
    mockRpc.mockResolvedValue({ data: "superadmin", error: null });
    const r = await run("/admin");
    expect(r.redirectPath).toBe("/forbidden");
  });

  it("5. Administrateur plateforme actif en AAL2 -> accès autorisé", async () => {
    loggedIn();
    mockRpc.mockResolvedValue({ data: "active", error: null });
    const r = await run("/admin/finance");
    expect(r.redirectPath).toBeNull();
    expect(r.status).toBe(200);
  });

  it("6. Administrateur plateforme en AAL1 avec facteur enrôlé -> /mfa/verify", async () => {
    loggedIn();
    mockRpc.mockResolvedValue({ data: "mfa_required", error: null });
    mockGetAAL.mockResolvedValue({ data: { currentLevel: "aal1", nextLevel: "aal2" } });
    const r = await run("/admin");
    expect(r.redirectPath).toBe("/mfa/verify");
  });

  it("7. Administrateur plateforme sans facteur -> /mfa/enroll", async () => {
    loggedIn();
    mockRpc.mockResolvedValue({ data: "mfa_required", error: null });
    mockGetAAL.mockResolvedValue({ data: { currentLevel: "aal1", nextLevel: "aal1" } });
    const r = await run("/admin");
    expect(r.redirectPath).toBe("/mfa/enroll");
  });

  it("8. Statut 'active' mais session locale en AAL1 -> MFA exigée", async () => {
    loggedIn();
    mockRpc.mockResolvedValue({ data: "active", error: null });
    mockGetAAL.mockResolvedValue({ data: { currentLevel: "aal1", nextLevel: "aal2" } });
    const r = await run("/admin");
    expect(r.redirectPath).toBe("/mfa/verify");
  });

  it("9. Administrateur plateforme en attente de MFA : les pages /mfa restent accessibles", async () => {
    loggedIn();
    mockRpc.mockResolvedValue({ data: "mfa_required", error: null });
    mockGetAAL.mockResolvedValue({ data: { currentLevel: "aal1", nextLevel: "aal2" } });
    const r = await run("/mfa/verify");
    expect(r.redirectPath).toBeNull();
  });

  it("10. Non administrateur sur /mfa -> /forbidden", async () => {
    loggedIn();
    const r = await run("/mfa/enroll");
    expect(r.redirectPath).toBe("/forbidden");
  });

  it("11. Pas de boucle : /forbidden est servi sans redirection à un non administrateur", async () => {
    loggedIn();
    const r = await run("/forbidden");
    expect(r.redirectPath).toBeNull();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("12. Non administrateur connecté sur /login : page servie (changement de compte possible)", async () => {
    loggedIn();
    const r = await run("/login");
    expect(r.redirectPath).toBeNull();
  });

  it("13. Administrateur plateforme connecté sur /login -> /", async () => {
    loggedIn();
    mockRpc.mockResolvedValue({ data: "active", error: null });
    const r = await run("/login");
    expect(r.redirectPath).toBe("/");
  });

  it("14. Visiteur non connecté : /login et /forbidden servis sans redirection", async () => {
    expect((await run("/login")).redirectPath).toBeNull();
    expect((await run("/forbidden")).redirectPath).toBeNull();
  });
});
