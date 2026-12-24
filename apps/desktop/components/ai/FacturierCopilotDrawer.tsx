"use client";

import * as React from "react";
import {
  Sparkles,
  Send,
  Trash2,
  ArrowUpRight,
  Loader2,
  Bot,
  User as UserIcon,
  WifiOff,
  RefreshCw,
  X,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetClose,
} from "@workspace/ui/components/sheet";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { cn } from "@/lib/utils";
import { useStore } from "@/lib/store";
import { dispatchCommandNavigation } from "@/lib/command-navigation";
import {
  askFacturierCopilotAction,
  getCopilotStatusAction,
  getCopilotContextSuggestionsAction,
  type CopilotActionButton,
  type CopilotDraftPrefill,
  type CopilotHistoryMessage,
  type CopilotKpiCard,
  type CopilotResponse,
} from "@/app/actions/ai-copilot.actions";

export interface FacturierCopilotDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contextTab?: string;
  onNavigate?: (page: string) => void;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  response?: CopilotResponse;
  error?: string;
}

interface CopilotWindow extends Window {
  __facturierCopilotQuotePrefill?: CopilotDraftPrefill;
  __facturierCopilotInvoicePrefill?: CopilotDraftPrefill;
}

export const DEFAULT_COPILOT_PROMPTS: string[] = [
  "📊 Bilan trésorerie & CA",
  "⚠️ Factures en retard à relancer",
  "📦 Audit des stocks critiques",
  "✨ Préparer un nouveau devis client",
  "🏆 Top clients & performance équipe",
  "⚖️ Calcul des taxes & gestion des avoirs",
];

export const QUICK_COPILOT_PROMPTS = DEFAULT_COPILOT_PROMPTS;

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-foreground tabular-nums">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-muted text-foreground font-mono text-[11px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedMarkdown({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed text-foreground/90">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;

        if (trimmed.startsWith("- ") || trimmed.startsWith("• ")) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary/70 shrink-0" />
              <span className="flex-1">{renderInlineMarkdown(trimmed.slice(2))}</span>
            </div>
          );
        }

        const numberedMatch = trimmed.match(/^(\d+\.)\s+(.*)$/);
        if (numberedMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="font-mono text-xs font-bold text-primary shrink-0 mt-0.5">
                {numberedMatch[1]}
              </span>
              <span className="flex-1">{renderInlineMarkdown(numberedMatch[2])}</span>
            </div>
          );
        }

        return <p key={idx}>{renderInlineMarkdown(trimmed)}</p>;
      })}
    </div>
  );
}

const KPI_TONE_CLASSES: Record<NonNullable<CopilotKpiCard["tone"]>, string> = {
  emerald:
    "bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200/80 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-300",
  rose: "bg-rose-50/80 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-800/50 text-rose-700 dark:text-rose-300",
  amber:
    "bg-amber-50/80 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-800/50 text-amber-700 dark:text-amber-300",
  blue: "bg-blue-50/80 dark:bg-blue-950/30 border-blue-200/80 dark:border-blue-800/50 text-blue-700 dark:text-blue-300",
};

function buildWelcomeMessage(companyName = "votre entreprise"): ChatMessage {
  return {
    id: "copilot-welcome",
    role: "assistant",
    content: `Bonjour ! Je suis **Facturier Copilot**, votre assistant de pilotage financier et commercial connecté en temps réel aux comptes de **${companyName}**.\n- Suivez votre trésorerie, vos créances clients et l'état de vos stocks.\n- Préparez un devis ou une facture en 1 clic, ou obtenez une synthèse sur vos taxes et vos avoirs.`,
  };
}

const INITIAL_WELCOME_MESSAGE: ChatMessage = buildWelcomeMessage();

export function FacturierCopilotDrawer({
  open,
  onOpenChange,
  contextTab,
  onNavigate,
}: FacturierCopilotDrawerProps) {
  const [companyName, setCompanyName] = React.useState<string>("votre entreprise");
  const [suggestions, setSuggestions] = React.useState<string[]>(DEFAULT_COPILOT_PROMPTS);
  const [messages, setMessages] = React.useState<ChatMessage[]>([INITIAL_WELCOME_MESSAGE]);
  const [inputValue, setInputValue] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(false);

  const [isOnline, setIsOnline] = React.useState<boolean>(() =>
    typeof window !== "undefined" ? window.navigator.onLine : true
  );
  const [serverOfflineError, setServerOfflineError] = React.useState(false);
  // Disponibilité du service IA distant (≠ connexion Internet locale) : panne/surcharge 429/5xx/timeout
  const [serviceUnavailable, setServiceUnavailable] = React.useState(false);
  const lastPromptRef = React.useRef<string>("");

  const [hasApiKey, setHasApiKey] = React.useState<boolean | null>(null);
  const [keyStatusLabel, setKeyStatusLabel] = React.useState<string | null>(null);

  const messagesEndRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const isOfflineLocked = !isOnline || serverOfflineError;

  const refreshConnectionAndKeyStatus = React.useCallback(async () => {
    const onlineNow = typeof window !== "undefined" ? window.navigator.onLine : true;
    setIsOnline(onlineNow);
    if (onlineNow) {
      setServerOfflineError(false);
    }

    try {
      const status = await getCopilotStatusAction();
      if (status.success) {
        setHasApiKey(status.data.hasApiKey);
        if (status.data.hasApiKey && status.data.maskedKey) {
          setKeyStatusLabel(
            `${status.data.provider === "openai" ? "OpenAI" : "Gemini"} (${status.data.maskedKey})`
          );
        }
      }
    } catch {
      // Non bloquant
    }

    try {
      const sugRes = await getCopilotContextSuggestionsAction(contextTab);
      if (sugRes.success && sugRes.data) {
        const cName = sugRes.data.companyName;
        setCompanyName(cName);
        if (sugRes.data.suggestions && sugRes.data.suggestions.length > 0) {
          setSuggestions(sugRes.data.suggestions);
        }
        setMessages((prev) => {
          if (prev.length === 1 && prev[0].id === "copilot-welcome") {
            return [buildWelcomeMessage(cName)];
          }
          return prev;
        });
      }
    } catch {
      // Non bloquant
    }
  }, [contextTab]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;

    const syncOnline = () => {
      setIsOnline(window.navigator.onLine);
      if (window.navigator.onLine) {
        setServerOfflineError(false);
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  React.useEffect(() => {
    if (open) {
      void refreshConnectionAndKeyStatus();
    }
  }, [open, refreshConnectionAndKeyStatus]);

  React.useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const handleClear = () => {
    setMessages([buildWelcomeMessage(companyName)]);
    setInputValue("");
    setServiceUnavailable(false);
    if (typeof window !== "undefined" && window.navigator.onLine) {
      setIsOnline(true);
      setServerOfflineError(false);
    }
  };

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || isLoading || isOfflineLocked) return;

    const historyPayload: CopilotHistoryMessage[] = messages
      .filter((m) => m.id !== "copilot-welcome" && !m.error && !m.response?.errorCode)
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInputValue("");
    setIsLoading(true);
    lastPromptRef.current = trimmed;
    setServiceUnavailable(false);

    try {
      const thinkingDelayMs = process.env.NODE_ENV === "test" ? 20 : 220;
      const [res] = await Promise.all([
        askFacturierCopilotAction(trimmed, contextTab, historyPayload),
        new Promise((resolve) => setTimeout(resolve, thinkingDelayMs)),
      ]);

      if (!res.success) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            content: res.error || "Impossible d'analyser cette demande.",
            error: res.error,
          },
        ]);
        return;
      }

      if (res.data.errorCode === "OFFLINE_REQUIRED") {
        setServerOfflineError(true);
        setMessages((prev) => [
          ...prev,
          {
            id: res.data.id,
            role: "assistant",
            content: res.data.answerMarkdown,
            response: res.data,
            error: res.data.answerMarkdown,
          },
        ]);
        return;
      }

      if (res.data.errorCode === "SERVICE_UNAVAILABLE") {
        // Panne temporaire du service tiers : la connexion Internet reste considérée active,
        // la saisie n'est PAS verrouillée et l'utilisateur peut réessayer.
        setServiceUnavailable(true);
        setMessages((prev) => [
          ...prev,
          {
            id: res.data.id,
            role: "assistant",
            content: res.data.answerMarkdown,
            response: res.data,
            error: res.data.answerMarkdown,
          },
        ]);
        return;
      }

      if (res.data.errorCode === "API_KEY_REQUIRED") {
        setHasApiKey(false);
        setMessages((prev) => [
          ...prev,
          {
            id: res.data.id,
            role: "assistant",
            content: res.data.answerMarkdown,
            response: res.data,
            error: res.data.answerMarkdown,
          },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: res.data.id,
          role: "assistant",
          content: res.data.answerMarkdown,
          response: res.data,
          error: res.data.errorCode ? res.data.answerMarkdown : undefined,
        },
      ]);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "Erreur inattendue de l'assistant.";
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: errMsg,
          error: errMsg,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendPrompt(inputValue);
  };

  const handleActionClick = (btn: CopilotActionButton) => {
    const prefill = btn.filterPayload?.prefillDraft;
    if (prefill) {
      const store = useStore.getState();
      const win = typeof window !== "undefined" ? (window as CopilotWindow) : null;

      if (prefill.kind === "quote") {
        if (win) {
          win.__facturierCopilotQuotePrefill = prefill;
          win.dispatchEvent(new CustomEvent("facturier:copilot-prefill", { detail: prefill }));
        }
        store.setQuoteDraft({
          selectedClient: prefill.selectedClient
            ? {
                id: prefill.selectedClient.id,
                name: prefill.selectedClient.name,
                email: prefill.selectedClient.email || "",
                phone: prefill.selectedClient.phone || "",
                address: prefill.selectedClient.address || "",
                nif: prefill.selectedClient.nif || undefined,
                rccm: prefill.selectedClient.rccm || undefined,
              }
            : null,
          items: prefill.items,
          subject: prefill.subject,
          notes: prefill.notes,
        });
      } else {
        if (win) {
          win.__facturierCopilotInvoicePrefill = prefill;
          win.dispatchEvent(new CustomEvent("facturier:copilot-prefill", { detail: prefill }));
        }
        store.setInvoiceDraft({
          selectedClient: prefill.selectedClient
            ? {
                id: prefill.selectedClient.id,
                name: prefill.selectedClient.name,
                email: prefill.selectedClient.email || "",
                phone: prefill.selectedClient.phone || "",
                address: prefill.selectedClient.address || "",
                nif: prefill.selectedClient.nif || undefined,
                rccm: prefill.selectedClient.rccm || undefined,
              }
            : null,
          items: prefill.items,
          subject: prefill.subject,
          notes: prefill.notes,
        });
      }
    }

    dispatchCommandNavigation(
      onNavigate,
      btn.targetTab,
      btn.filterPayload?.searchQuery,
      btn.filterPayload?.statusFilter
    );
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-full sm:max-w-[440px] lg:max-w-[440px] p-0 flex flex-col gap-0 overflow-hidden bg-background"
      >
        {/* En-tête du Copilot Cloud IA */}
        <SheetHeader className="px-4 py-3.5 border-b border-border bg-card/95 backdrop-blur-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={cn(
                  "w-10 h-10 rounded-xl text-white flex items-center justify-center shadow-md shrink-0",
                  isOfflineLocked
                    ? "bg-gradient-to-br from-rose-500 to-amber-600 shadow-rose-500/20"
                    : "bg-gradient-to-br from-blue-600 to-indigo-600 shadow-blue-600/20"
                )}
              >
                {isOfflineLocked ? <WifiOff className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <SheetTitle className="text-base font-bold text-foreground truncate flex items-center gap-1.5">
                  <span>Facturier Copilot</span>
                  <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    IA
                  </span>
                </SheetTitle>
                <SheetDescription
                  className={cn(
                    "flex items-center gap-1.5 text-[11px] font-medium mt-0.5",
                    isOfflineLocked
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  )}
                >
                  {isOfflineLocked ? (
                    <span className="truncate">🔴 Hors-ligne • Connexion Internet requise</span>
                  ) : serviceUnavailable ? (
                    <span className="truncate text-amber-600 dark:text-amber-400">
                      🟠 Connecté • Service IA momentanément indisponible
                    </span>
                  ) : hasApiKey === false ? (
                    // ADR-0102 : sans clé IA côté serveur, ne pas annoncer un assistant « connecté ».
                    <span className="truncate text-amber-600 dark:text-amber-400" title="Clé API absente du serveur">
                      🟠 Service IA non configuré
                    </span>
                  ) : (
                    <>
                      <span className="relative flex h-2 w-2 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                      </span>
                      <span className="truncate">Assistant Financier Connecté • Données en direct</span>
                    </>
                  )}
                </SheetDescription>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleClear}
                aria-label="Nouvelle conversation (Effacer l'historique)"
                title="Nouvelle conversation (Effacer l'historique)"
                className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground gap-1.5 shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Effacer</span>
              </Button>
              <SheetClose asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Fermer"
                  className="h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer rounded-lg"
                >
                  <X className="w-4 h-4" />
                </Button>
              </SheetClose>
            </div>
          </div>
        </SheetHeader>

        {/* Barre de Suggestions Rapides (Quick Prompts en 1 clic) */}
        <div className="px-4 py-2 border-b border-border/60 bg-muted/20 shrink-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
            Suggestions rapides (1 clic)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                disabled={isLoading || isOfflineLocked}
                onClick={() => void sendPrompt(suggestion)}
                className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium bg-card border border-border/80 hover:border-primary/50 hover:bg-primary/5 hover:text-primary transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed text-left"
              >
                {suggestion}
              </button>
            ))}
          </div>
        </div>

        {/* Fil de discussion avec Blocage Hors-Ligne, Config Clé API & Generative UI */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {isOfflineLocked && (
            <div
              data-testid="copilot-offline-banner"
              className="rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/30 p-4 space-y-3"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-900/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <WifiOff className="w-4 h-4" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Connexion Internet requise pour Facturier Copilot
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    L&apos;agent intelligent Facturier Copilot nécessite une connexion Internet active pour solliciter le modèle de raisonnement Cloud. Vos opérations de facturation, devis, avoirs et trésorerie restent 100 % disponibles hors-ligne.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void refreshConnectionAndKeyStatus()}
                className="w-full h-8 text-xs gap-1.5 border-rose-200 dark:border-rose-800 bg-card hover:bg-rose-100/50 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Vérifier la connexion</span>
              </Button>
            </div>
          )}

          {!isOfflineLocked && serviceUnavailable && (
            <div
              data-testid="copilot-service-banner"
              className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-3"
            >
              <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                Votre connexion Internet est active, mais le service d&apos;intelligence artificielle est temporairement surchargé. Une nouvelle tentative automatique a déjà été effectuée.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isLoading || !lastPromptRef.current}
                onClick={() => void sendPrompt(lastPromptRef.current)}
                className="w-full h-8 text-xs gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Réessayer la dernière question</span>
              </Button>
            </div>
          )}

          {messages.map((msg) => {
            if (msg.role === "user") {
              return (
                <div key={msg.id} className="flex items-start justify-end gap-2">
                  <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-primary text-primary-foreground px-3.5 py-2.5 text-[13px] shadow-sm">
                    {msg.content}
                  </div>
                  <div className="w-7 h-7 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                    <UserIcon className="w-3.5 h-3.5" />
                  </div>
                </div>
              );
            }

            const res = msg.response;
            return (
              <div key={msg.id} className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                  <Bot className="w-3.5 h-3.5" />
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  {res?.executedTool && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                      <span>✓ {res.executedTool}</span>
                    </div>
                  )}

                  <div
                    className={cn(
                      "rounded-2xl rounded-tl-sm border p-3.5 shadow-xs space-y-3",
                      msg.error
                        ? "bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 text-rose-800 dark:text-rose-200"
                        : "bg-card border-border"
                    )}
                  >
                    <FormattedMarkdown content={msg.content} />

                    {res?.kpiCards && res.kpiCards.length > 0 && (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        {res.kpiCards.map((kpi, idx) => (
                          <div
                            key={`${msg.id}-kpi-${idx}`}
                            className={cn(
                              "rounded-xl border px-2.5 py-2 min-w-0",
                              KPI_TONE_CLASSES[kpi.tone || "blue"]
                            )}
                          >
                            <div className="text-[10px] font-medium opacity-80 leading-tight">
                              {kpi.label}
                            </div>
                            <div className="text-xs sm:text-[13px] font-bold tabular-nums break-words leading-snug mt-0.5">
                              {kpi.value}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {res?.actionButtons && res.actionButtons.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-border/60">
                        {res.actionButtons.map((btn, idx) => (
                          <Button
                            key={`${msg.id}-act-${idx}`}
                            type="button"
                            size="sm"
                            variant={idx === 0 ? "default" : "outline"}
                            onClick={() => handleActionClick(btn)}
                            className="h-8 text-xs gap-1.5 cursor-pointer"
                          >
                            <span>{btn.label}</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {isLoading && (
            <div className="flex items-center gap-2.5 text-xs text-muted-foreground pl-1">
              <div className="w-7 h-7 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shrink-0">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              </div>
              <span className="animate-pulse font-medium">
                Analyse et synthèse des données en cours...
              </span>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Zone de saisie en bas */}
        <form
          onSubmit={handleSubmit}
          className="p-3.5 border-t border-border bg-card flex items-center gap-2 shrink-0"
        >
          <Input
            ref={inputRef}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={
              isOfflineLocked
                ? "Connexion Internet requise..."
                : "Interrogez vos comptes, un client ou préparez un document..."
            }
            disabled={isLoading || isOfflineLocked}
            className="flex-1 h-10 text-xs bg-background"
          />
          <Button
            type="submit"
            size="icon"
            disabled={isLoading || isOfflineLocked || !inputValue.trim()}
            aria-label="Envoyer au Copilot"
            className="h-10 w-10 shrink-0 cursor-pointer"
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
