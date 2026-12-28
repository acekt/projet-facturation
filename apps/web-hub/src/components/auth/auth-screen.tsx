import type { ReactNode } from "react";
import Image from "next/image";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@workspace/ui/components/card";
import { ThemeToggle } from "@/components/theme-toggle";

/** Cadre commun de la connexion et du double facteur (ADR-0106) : même logo, même carte, même largeur. */
export function AuthScreen({ title, description, children, footer }: {
  title: string;
  description: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center p-4 py-16 bg-background text-foreground relative">
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center gap-3">
          <div className="h-14 w-14 rounded-2xl bg-white border border-border flex items-center justify-center shadow-xs p-2">
            <Image src="/logo.png" alt="" width={48} height={48} className="object-contain" priority />
          </div>
          <div>
            <p className="text-xl font-bold tracking-tight">Facturier Hub</p>
            <p className="text-sm text-muted-foreground mt-0.5">Entreprises clientes, licences et postes</p>
          </div>
        </div>
        <Card className="gap-4 bg-card border-border shadow-sm">
          <CardHeader className="space-y-1">
            <CardTitle className="text-lg font-semibold">
              <h1>{title}</h1>
            </CardTitle>
            <CardDescription className="text-sm">{description}</CardDescription>
          </CardHeader>
          <CardContent>{children}</CardContent>
          {footer && <CardFooter className="flex flex-col items-center gap-2 border-t border-border pt-4 text-xs text-muted-foreground text-center">{footer}</CardFooter>}
        </Card>
      </div>
    </div>
  );
}

export function AuthError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-xs font-medium text-destructive">
      {children}
    </p>
  );
}
