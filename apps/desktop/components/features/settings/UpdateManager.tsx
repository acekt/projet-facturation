"use client";

import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@workspace/ui/components/card";
import { Button } from "@workspace/ui/components/button";
import { 
  DownloadCloud, 
  RefreshCw, 
  CheckCircle2, 
  AlertCircle, 
  Sparkles, 
  Laptop, 
  HardDrive 
} from "lucide-react";
import { getErrorMessage } from "@/lib/utils/action-error";
import { formatUpdateSize, installUpdate, startUpdate, useAppUpdate } from "@/lib/app-update";
import { requestNavigation } from "@/lib/navigation-guard";

export function UpdateManager() {
  const update = useAppUpdate();
  const [appVersion, setAppVersion] = React.useState<string>("");
  const [userDataPath, setUserDataPath] = React.useState<string>("");
  const [isUnsupported, setIsUnsupported] = React.useState(false);
  const [localError, setLocalError] = React.useState<string | null>(null);

  // Le même état que le bouton « Mettre à jour » de la barre du haut (ADR-0107).
  const status = isUnsupported ? 'unsupported' : localError ? 'error' : update.status;
  const progress = Math.round(update.percent ?? 0);
  const size = formatUpdateSize(update.size);

  React.useEffect(() => {
    if (!window.electron) return;
    window.electron.getVersion().then(setAppVersion).catch(() => {});
    window.electron.getUserDataPath().then(setUserDataPath).catch(() => {});
  }, []);

  const handleCheckForUpdates = async () => {
    // Audit 24/12 (D11) : hors de l'application installée (navigateur, mode développement), aucune vérification
    // n'a lieu ; l'écran affichait pourtant « version la plus récente ».
    if (!window.electron?.updater) {
      setIsUnsupported(true);
      return;
    }
    setLocalError(null);
    try {
      const res = await window.electron.updater.check();
      if (res.isDev) setIsUnsupported(true);
      else if (!res.success) setLocalError(res.error || "Échec de la vérification");
    } catch (e: unknown) {
      setLocalError(getErrorMessage(e, "Échec de connexion au serveur de mises à jour"));
    }
  };

  const handleUpdate = async () => {
    setLocalError(null);
    const res = await startUpdate();
    if (!res.success) setLocalError(res.error || "Échec du téléchargement");
  };

  const handleInstall = () =>
    requestNavigation(() => {
      void installUpdate().then((res) => {
        if (!res.success) setLocalError(res.error || "Impossible d'installer la mise à jour");
      });
    });

  return (
    <Card className="bg-card border-border">
      <CardHeader>
        <div className="flex items-center gap-2">
          <DownloadCloud className="w-5 h-5 text-primary" />
          <CardTitle className="text-lg">Mises à jour & Maintenance</CardTitle>
        </div>
        <CardDescription>
          Version installée, recherche et installation des nouvelles versions
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Informations système */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex items-center gap-3 p-3.5 rounded-xl bg-secondary border border-border">
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
              <Laptop className="w-5 h-5 text-primary" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Version installée</p>
              <p className="text-sm font-bold text-foreground">{appVersion ? `v${appVersion}` : "Inconnue hors de l'application installée"}</p>
            </div>
          </div>

          <div className="flex items-center gap-3 p-3.5 rounded-xl bg-secondary border border-border">
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5 text-primary" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground font-medium">Stockage local sécurisé</p>
              <p className="text-xs font-mono text-foreground truncate" title={userDataPath || "AppData"}>
                {userDataPath || "AppData/Roaming/Facturier"}
              </p>
            </div>
          </div>
        </div>

        {/* État de la mise à jour */}
        <div className="p-4 rounded-xl border border-border bg-card space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                <span>Canal de mise à jour officiel</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary/10 text-primary border border-primary/20">
                  Stable
                </span>
              </h4>
              <p className="text-xs text-muted-foreground">
                Vérifié à chaque démarrage, puis toutes les 6 heures. Le téléchargement ne commence qu&apos;avec votre accord.
              </p>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCheckForUpdates}
              disabled={status === 'checking' || status === 'downloading'}
              className="gap-2 shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${status === 'checking' ? 'animate-spin' : ''}`} />
              <span>{status === 'checking' ? 'Vérification...' : 'Vérifier maintenant'}</span>
            </Button>
          </div>

          {/* Feedback dynamique selon le statut */}
          {status === 'not-available' && (
            <div className="flex items-center gap-2 text-xs font-medium text-foreground bg-secondary/80 p-3 rounded-lg border border-border">
              <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
              <span>Vous disposez de la version la plus récente de Facturier{appVersion ? ` (v${appVersion})` : ""}.</span>
            </div>
          )}

          {status === 'unsupported' && (
            <div role="status" className="flex items-center gap-2 text-xs font-medium text-foreground bg-secondary/80 p-3 rounded-lg border border-border">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Vérification impossible ici : les mises à jour ne sont vérifiées que dans l&apos;application Facturier installée.</span>
            </div>
          )}

          {(status === 'available' || (status === 'error' && update.version)) && (
            <div className="space-y-3 p-3.5 rounded-lg bg-primary/5 border border-primary/20">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" />
                  <span className="text-xs font-bold text-foreground">
                    Nouvelle version disponible : v{update.version}{size ? ` (${size})` : ""}
                  </span>
                </div>
                <Button
                  size="sm"
                  onClick={() => void handleUpdate()}
                  className="bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 h-8 text-xs cursor-pointer"
                >
                  <DownloadCloud className="w-3.5 h-3.5" />
                  <span>{status === 'error' ? "Réessayer" : "Mettre à jour"}</span>
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Vous pouvez continuer à travailler pendant le téléchargement. Facturier redémarrera ensuite pour l&apos;installer.
              </p>
              {update.releaseNotes && (
                <p className="text-[11px] text-muted-foreground leading-relaxed whitespace-pre-line">
                  {update.releaseNotes}
                </p>
              )}
            </div>
          )}

          {status === 'downloading' && (
            <div className="space-y-2 p-3.5 rounded-lg bg-secondary border border-border">
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="text-foreground">Téléchargement de la mise à jour...</span>
                <span className="text-primary font-bold">{progress}%</span>
              </div>
              <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                <div 
                  className="bg-primary h-full transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {status === 'downloaded' && (
            <div className="flex items-center justify-between gap-4 p-3.5 rounded-lg bg-primary/10 border border-primary/30">
              <div className="flex items-center gap-2 text-xs font-medium text-foreground">
                <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                <span>La version {update.version} est prête. Redémarrez Facturier quand vous voulez pour l&apos;installer.</span>
              </div>
              <Button
                size="sm"
                onClick={handleInstall}
                className="bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 h-8 text-xs shrink-0 cursor-pointer"
              >
                <span>Redémarrer et installer</span>
              </Button>
            </div>
          )}

          {status === 'error' && (
            <div className="flex items-center gap-2 text-xs text-destructive bg-destructive/10 p-3 rounded-lg border border-destructive/20">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{localError || update.error || "Impossible de contacter le serveur de mise à jour."}</span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
