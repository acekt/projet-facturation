"use client";

import { useTheme } from "next-themes";
import { ThemeSwitch } from "@workspace/ui/components/theme-switch";

/** Clair ou sombre, sur les écrans d'avant la connexion. Ensuite, le choix est dans le menu du compte, avec « Auto ». */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return <ThemeSwitch theme={resolvedTheme} onChange={setTheme} />;
}
