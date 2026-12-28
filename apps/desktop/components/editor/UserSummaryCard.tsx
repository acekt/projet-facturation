"use client";

import * as React from "react";
import { ShieldCheck, CheckCircle2, XCircle, Save } from "lucide-react";
import { StatusBadge } from "@workspace/ui/components/status-badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@workspace/ui/components/card";
import { Button } from "@workspace/ui/components/button";
import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar";
import { getInitials } from "@/lib/utils";

interface UserSummaryCardProps {
  name: string;
  email: string;
  role: "admin" | "user";
  isActive: boolean;
  isSubmitting: boolean;
  isEditing: boolean;
}

export function UserSummaryCard({
  name,
  email,
  role,
  isActive,
  isSubmitting,
  isEditing,
}: UserSummaryCardProps) {
  return (
    <Card className="bg-card border-border sticky top-0 shadow-sm gap-4">
      <CardHeader>
        <CardTitle className="text-foreground font-semibold text-base">Fiche utilisateur</CardTitle>
        <CardDescription className="text-xs">
          Aperçu avant enregistrement
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* AVATAR + NOM */}
        <div className="flex items-center gap-3 p-3 rounded-xl bg-secondary/50 border border-border">
          <Avatar className="w-11 h-11 ring-2 ring-primary/20">
            <AvatarFallback className="bg-primary text-primary-foreground font-bold text-sm">
              {getInitials(name, "U")}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground truncate">
              {name.trim() || "Nom à saisir"}
            </p>
            <p className="text-xs text-muted-foreground truncate">
              {email || "Adresse e-mail à saisir"}
            </p>
          </div>
        </div>

        {/* DÉTAILS DU COMPTE */}
        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between p-2 rounded-lg bg-background border border-border/70">
            <span className="text-muted-foreground flex items-center gap-1.5 font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-primary" />
              Rôle
            </span>
            <span className="font-medium text-foreground">{role === "admin" ? "Administrateur" : "Opérateur"}</span>
          </div>

          <div className="flex items-center justify-between p-2 rounded-lg bg-background border border-border/70">
            <span className="text-muted-foreground flex items-center gap-1.5 font-medium">
              {isActive ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <XCircle className="w-3.5 h-3.5 text-destructive" />
              )}
              Statut du compte
            </span>
            <StatusBadge variant={isActive ? "active" : "inactive"} label={isActive ? "Actif" : "Inactif"} />
          </div>
        </div>

        {/* BOUTON D'ACTION PRINCIPAL */}
        <div className="pt-2">
          <Button
            type="submit"
            className="w-full h-11 gap-2 cursor-pointer"
            disabled={isSubmitting}
          >
            <Save className="w-4 h-4" />
            {isSubmitting
              ? "Enregistrement…"
              : isEditing
              ? "Enregistrer (Ctrl+S)"
              : "Créer le compte (Ctrl+S)"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
