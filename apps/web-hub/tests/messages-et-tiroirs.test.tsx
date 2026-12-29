// @vitest-environment jsdom
import React, { act, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Building2 } from "lucide-react";
import { SidePanel } from "@/components/admin/side-panel";
import { ToastProvider, useToast } from "@/components/admin/toast-context";

/** Les messages s'affichent en bas à droite, là où un tiroir place ses boutons (ADR-0106, complément du 29/12). */
let root: Root;
let toast: ReturnType<typeof useToast>;
let setOpen: (open: boolean) => void;

function Screen() {
  const [open, set] = useState(false);
  const messages = useToast();
  useEffect(() => { toast = messages; setOpen = set; }, [messages]);
  return (
    <SidePanel open={open} onOpenChange={set} icon={Building2} title="Suspendre" description="Motif demandé" onSubmit={() => {}} submitLabel="Suspendre">
      <input aria-label="Motif" />
    </SidePanel>
  );
}

const region = () => document.querySelector("[data-toast-region]") as HTMLElement;
const panel = () => document.querySelector("[role=dialog]");

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<ToastProvider><Screen /></ToastProvider>));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("Messages et tiroirs du Hub", () => {
  it("ouvrir un tiroir ferme les confirmations affichées, mais garde une erreur au-dessus de ses boutons", async () => {
    await act(async () => { toast.success("Entreprise suspendue"); toast.info("Information"); toast.error("Échec"); });
    expect(region().textContent).toContain("Entreprise suspendue");
    expect(region().className).toContain("bottom-4");

    await act(async () => setOpen(true));
    expect(panel()).not.toBeNull();
    expect(region().textContent).toBe("Échec");
    expect(region().className).toContain("bottom-24");

    await act(async () => setOpen(false));
    expect(region().className).toContain("bottom-4");
  });

  it("la confirmation d'une action faite dans le tiroir reste affichée après sa fermeture", async () => {
    await act(async () => setOpen(true));
    await act(async () => { toast.success("Entreprise suspendue"); setOpen(false); });
    expect(region().textContent).toContain("Entreprise suspendue");
  });

  it("fermer un message ne ferme pas le tiroir ; cliquer ailleurs, si", async () => {
    await act(async () => setOpen(true));
    await act(async () => toast.error("Échec"));
    // Le tiroir n'écoute les clics extérieurs qu'à l'instant suivant son ouverture.
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const press = (el: Element) => act(async () => {
      el.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
      (el as HTMLElement).click();
    });
    await press(region().querySelector("button")!);
    expect(region().textContent).toBe("");
    expect(panel()).not.toBeNull();

    await press(document.body);
    expect(panel()).toBeNull();
  });
});
