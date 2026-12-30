"use client";

import * as React from "react";
import { ArrowUp, ArrowUpRight, Check, CloudOff, Loader2, RefreshCw, SquarePen, WifiOff, X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetDescription, SheetClose } from "@workspace/ui/components/sheet";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { IconBubble } from "@workspace/ui/components/icon-tile";
import { Illustration } from "@workspace/ui/components/illustration";
import { cn } from "@/lib/utils";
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
  /** Question posée ailleurs (tableau de bord), envoyée une seule fois : `id` change à chaque demande. */
  question?: { id: number; text: string } | null;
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
  "Bilan de la trésorerie et des ventes",
  "Factures en retard à relancer",
  "Stocks critiques",
  "Préparer un nouveau devis",
  "Meilleurs clients et équipe",
  "Calcul des taxes et avoirs",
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
          className="rounded-md bg-secondary px-1.5 py-0.5 font-code text-xs text-foreground"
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
    <div className="space-y-1.5 text-base text-foreground select-text">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;

        if (trimmed.startsWith("- ") || trimmed.startsWith("• ")) {
          return (
            <div key={idx} className="flex items-start gap-2.5">
              <span className="mt-[9px] size-1.5 shrink-0 rounded-full bg-royal" />
              <span className="flex-1">{renderInlineMarkdown(trimmed.slice(2))}</span>
            </div>
          );
        }

        const numberedMatch = trimmed.match(/^(\d+\.)\s+(.*)$/);
        if (numberedMatch) {
          return (
            <div key={idx} className="flex items-start gap-2.5">
              <span className="shrink-0 font-bold text-primary tabular-nums">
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
  emerald: "bg-turquoise-soft text-turquoise-ink",
  rose: "bg-corail-soft text-corail-ink",
  amber: "bg-ambre-soft text-ambre-ink",
  blue: "bg-royal-soft text-royal-ink",
};

function buildWelcomeMessage(companyName = "votre entreprise"): ChatMessage {
  return {
    id: "copilot-welcome",
    role: "assistant",
    content: `Bonjour\u00a0! Posez-moi une question sur les comptes de **${companyName}** : trésorerie, factures à encaisser, stock, taxes ou avoirs.\nJe peux aussi préparer un devis ou une facture\u00a0: vous relisez, puis vous validez.`,
  };
}

const INITIAL_WELCOME_MESSAGE: ChatMessage = buildWelcomeMessage();

export function FacturierCopilotDrawer({
  open,
  onOpenChange,
  contextTab,
  onNavigate,
  question,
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

  const messagesEndRef = React.useRef<HTMLDivElement>(null);

  const isOfflineLocked = !isOnline || serverOfflineError;

  const refreshConnectionAndKeyStatus = React.useCallback(async () => {
    const onlineNow = typeof window !== "undefined" ? window.navigator.onLine : true;
    setIsOnline(onlineNow);
    if (onlineNow) {
      setServerOfflineError(false);
    }

    try {
      const status = await getCopilotStatusAction();
      if (status.success) setHasApiKey(status.data.hasApiKey);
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

  // Question venue du tableau de bord. Hors ligne, elle attend dans le champ au lieu d'être perdue.
  const receiveQuestion = React.useEffectEvent((text: string) => {
    if (isLoading || isOfflineLocked) setInputValue(text);
    else void sendPrompt(text);
  });
  const receivedQuestionRef = React.useRef(0);
  React.useEffect(() => {
    if (!open || !question || question.id === receivedQuestionRef.current) return;
    receivedQuestionRef.current = question.id;
    receiveQuestion(question.text);
  }, [open, question]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendPrompt(inputValue);
  };

  const handleActionClick = (btn: CopilotActionButton) => {
    const prefill = btn.filterPayload?.prefillDraft;
    if (prefill) {
      // L'éditeur lit ce brouillon à son ouverture. Il n'est jamais poussé dans un éditeur déjà ouvert : il y
      // remplaçait la saisie en cours sans prévenir (ADR-0106).
      const win = window as CopilotWindow;
      if (prefill.kind === "quote") win.__facturierCopilotQuotePrefill = prefill;
      else win.__facturierCopilotInvoicePrefill = prefill;
    }

    dispatchCommandNavigation(
      onNavigate,
      btn.targetTab,
      btn.filterPayload?.searchQuery,
      btn.filterPayload?.statusFilter
    );
    onOpenChange(false);
  };

  const isNewConversation = messages.length === 1;
  const status = isOfflineLocked
    ? "Hors ligne\u00a0: une connexion Internet est requise."
    : serviceUnavailable
      ? "Le service est momentanément surchargé."
      : hasApiKey === false
        ? // ADR-0102 : sans clé côté serveur, ne pas annoncer un assistant prêt.
          "Le Copilot n'est pas activé sur cet ordinateur."
        : "Il lit vos factures, votre stock et votre trésorerie. Il prépare, vous décidez.";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="inset-y-auto top-[max(14px,calc(var(--boutons-fenetre,0px)+6px))] right-3.5 bottom-3.5 h-auto w-[calc(100vw-28px)] rounded-[28px] bg-background sm:max-w-[560px] lg:max-w-[560px]"
      >
        <header className="on-photo relative shrink-0 rounded-t-[28px] bg-[radial-gradient(90%_130%_at_12%_0%,#3e7bff_0%,rgba(62,123,255,0)_60%),linear-gradient(165deg,#1746d8_0%,#0c2a86_60%,#081b57_100%)] px-6 pt-6 pb-7 min-[480px]:pl-[176px]">
          <Illustration name="robot" className="absolute -top-1 -left-5 z-10 hidden h-[184px] w-[165px] drop-shadow-[0_18px_18px_rgba(3,10,40,.4)] min-[480px]:block" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <SheetTitle className="text-2xl text-white">Copilot</SheetTitle>
              <SheetDescription className="pt-1.5 text-base text-pretty text-[#e1eaff]" aria-live="polite">
                {status}
              </SheetDescription>
            </div>
            <div className="flex shrink-0 gap-2">
              {!isNewConversation && (
                <Button type="button" variant="glass" size="icon" onClick={handleClear} aria-label="Nouvelle conversation" title="Nouvelle conversation">
                  <SquarePen aria-hidden="true" />
                </Button>
              )}
              <SheetClose asChild>
                <Button type="button" variant="glass" size="icon" aria-label="Fermer" title="Fermer">
                  <X aria-hidden="true" />
                </Button>
              </SheetClose>
            </div>
          </div>
        </header>

        <div className="flex-1 space-y-3.5 overflow-y-auto px-6 pt-9 pb-5">
          {isOfflineLocked && (
            <div data-testid="copilot-offline-banner" className="panel space-y-3.5 p-4">
              <div className="flex items-start gap-3">
                <IconBubble icon={WifiOff} tone="corail" />
                <div className="min-w-0">
                  <h3 className="text-base font-bold">Le Copilot a besoin d&apos;Internet</h3>
                  <p className="pt-0.5 text-sm text-muted-foreground">
                    Il réfléchit sur un service en ligne. Vos factures, devis, avoirs et comptes restent disponibles hors connexion.
                  </p>
                </div>
              </div>
              <Button type="button" variant="outline" onClick={() => void refreshConnectionAndKeyStatus()} className="w-full">
                <RefreshCw aria-hidden="true" />
                Vérifier la connexion
              </Button>
            </div>
          )}

          {!isOfflineLocked && serviceUnavailable && (
            <div data-testid="copilot-service-banner" className="panel space-y-3.5 p-4">
              <div className="flex items-start gap-3">
                <IconBubble icon={CloudOff} tone="ambre" />
                <p className="min-w-0 text-sm text-muted-foreground">
                  Votre connexion fonctionne, mais le service d&apos;intelligence artificielle est surchargé. Une nouvelle tentative automatique a déjà été faite.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={isLoading || !lastPromptRef.current}
                onClick={() => void sendPrompt(lastPromptRef.current)}
                className="w-full"
              >
                <RefreshCw aria-hidden="true" />
                Reposer la dernière question
              </Button>
            </div>
          )}

          {messages.map((msg) => {
            if (msg.role === "user") {
              return (
                <div key={msg.id} className="flex justify-end">
                  <p className="max-w-[85%] rounded-2xl rounded-br-md bg-linear-to-b from-[#2e66ff] to-[#1450f5] px-4 py-2.5 text-base break-words whitespace-pre-wrap text-white shadow-[0_12px_22px_-14px_rgba(20,80,245,.9)] select-text">
                    {msg.content}
                  </p>
                </div>
              );
            }

            const res = msg.response;
            return (
              <div key={msg.id} className={cn("panel space-y-3.5 rounded-bl-md p-4", msg.error && "bg-corail-soft shadow-none")}>
                <FormattedMarkdown content={msg.content} />

                {res?.kpiCards && res.kpiCards.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {res.kpiCards.map((kpi, idx) => (
                      <div key={`${msg.id}-kpi-${idx}`} className={cn("min-w-0 rounded-xl px-3.5 py-2.5", KPI_TONE_CLASSES[kpi.tone || "blue"])}>
                        <div className="text-xs font-medium">{kpi.label}</div>
                        <div className="text-lg leading-snug font-bold break-words tabular-nums">{kpi.value}</div>
                      </div>
                    ))}
                  </div>
                )}

                {res?.actionButtons && res.actionButtons.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {res.actionButtons.map((btn, idx) => (
                      <Button key={`${msg.id}-act-${idx}`} type="button" variant={idx === 0 ? "default" : "outline"} onClick={() => handleActionClick(btn)}>
                        {btn.label}
                        <ArrowUpRight aria-hidden="true" />
                      </Button>
                    ))}
                  </div>
                )}

                {res?.executedTool && (
                  <Badge variant="success" className="max-w-full">
                    <Check aria-hidden="true" />
                    <span className="truncate">{res.executedTool}</span>
                  </Badge>
                )}
              </div>
            );
          })}

          {isNewConversation && (
            <div className="flex flex-wrap gap-2 pt-1">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  disabled={isLoading || isOfflineLocked}
                  onClick={() => void sendPrompt(suggestion)}
                  className="min-h-11 cursor-pointer rounded-full bg-primary-light px-4 py-2 text-left text-sm font-semibold text-primary transition-shadow hover:shadow-[inset_0_0_0_1.5px_var(--primary)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default disabled:opacity-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}

          {isLoading && (
            <p role="status" className="flex items-center gap-2.5 text-sm font-medium text-muted-foreground">
              <Loader2 className="size-[18px] animate-spin text-primary" aria-hidden="true" />
              Lecture de vos comptes…
            </p>
          )}
          <div ref={messagesEndRef} />
        </div>

        <form onSubmit={handleSubmit} className="shrink-0 border-t border-border px-6 pt-3.5 pb-[22px]">
          <div className="flex items-center rounded-2xl border border-input bg-card p-1 focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/15 has-[input:disabled]:opacity-60">
            <input
              aria-label="Question au Copilot"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={isOfflineLocked ? "Connexion Internet requise" : "Posez une question ou préparez un document"}
              disabled={isLoading || isOfflineLocked}
              className="h-12 min-w-0 flex-1 bg-transparent px-3.5 text-base text-foreground outline-none placeholder:text-muted-foreground"
            />
            <Button type="submit" size="icon-lg" disabled={isLoading || isOfflineLocked || !inputValue.trim()} aria-label="Envoyer au Copilot" className="rounded-xl">
              {isLoading ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
