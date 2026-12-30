import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { ToastProvider } from "@/components/admin/toast-context";

/** jsdom ne connaît ni la capture du pointeur ni ResizeObserver, dont se servent les menus, les bulles et les listes. */
export function installPointerSupport() {
  HTMLElement.prototype.hasPointerCapture ??= () => false;
  HTMLElement.prototype.setPointerCapture ??= () => {};
  HTMLElement.prototype.releasePointerCapture ??= () => {};
  HTMLElement.prototype.scrollIntoView ??= () => {};
  globalThis.ResizeObserver ??= class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

/** Rend un écran du Hub avec sa zone de messages. */
export const renderHub = (ui: ReactElement) => render(<ToastProvider>{ui}</ToastProvider>);
export const cleanHub = () => cleanup();

export const toastText = () => (document.querySelector("[data-toast-region]")?.textContent ?? "").replace(/\s/g, " ");

/** Carte de filtre d'une liste : son nombre, et si elle est choisie. */
export function filterCard(group: string, label: string) {
  const button = within(screen.getByRole("group", { name: group })).getByText(label).closest("button")!;
  return { button, count: Number(button.lastElementChild!.textContent!.replace(/\s/g, "")), isActive: button.getAttribute("aria-pressed") === "true" };
}

/** Noms des lignes d'une liste, dans l'ordre affiché. */
export const rowNames = () => Array.from(document.querySelectorAll('[data-slot="row-open"]'), (el) => el.textContent);
