"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { useStore, type DraftItem, type Quote, type Client } from "@/lib/store";
import { useShallow } from "zustand/react/shallow";
import { toast } from "sonner";
import { FullScreenDocumentViewer } from "@/components/fullscreen-document-viewer";
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal";
import { computeTotals, computeItemTotal } from "@/lib/math-logic";
import { formatCurrency, formatDate } from "@/lib/utils";
import { getQuoteById, createQuote, updateQuote, getQuotes } from "@/app/actions/quote.actions";
import { QuoteEditorHeader } from "@/components/editor/QuoteEditorHeader";
import { DocumentCommercialHeader } from "@/components/editor/DocumentCommercialHeader";
import { QuoteNotesCard } from "@/components/editor/QuoteNotesCard";
import { EditorItemsTable } from "@/components/editor/EditorItemsTable";
import { FiscalSummaryCard } from "@/components/editor/FiscalSummaryCard";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type { QuoteCreateRequest } from "@/lib/types/api";
import type { CopilotDraftPrefill } from "@/app/actions/ai-copilot.actions";

interface CopilotQuoteWindow extends Window {
  __facturierCopilotQuotePrefill?: CopilotDraftPrefill;
}

interface QuoteEditorProps {
  onBack: () => void;
  editingId?: string | null;
}

export function QuoteEditor({ onBack, editingId }: QuoteEditorProps) {
  const { clients, settings, quotes, setQuotes, services, setQuoteDraft, clearQuoteDraft } = useStore(
    useShallow((state) => ({
      clients: state.clients,
      settings: state.settings,
      quotes: state.quotes,
      setQuotes: state.setQuotes,
      services: state.services,
      setQuoteDraft: state.setQuoteDraft,
      clearQuoteDraft: state.clearQuoteDraft,
    }))
  );

  const isNew = !editingId;

  const normalizeDateValue = (value?: string | null, fallback = "") => {
    if (!value) return fallback;
    const trimmed = String(value).trim();
    const isoPrefix = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoPrefix) return isoPrefix[1];
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? fallback : parsed.toISOString().split("T")[0];
  };

  const [localDraft, setLocalDraft] = React.useState(() => {
    const today = new Date();
    const todayStr = today.toISOString().split("T")[0];
    const next30 = new Date(today);
    next30.setDate(today.getDate() + 30);
    const next30Str = next30.toISOString().split("T")[0];

    if (editingId) {
      const storeState = useStore.getState();
      const existingQuote = storeState.quotes.find((q) => q.id === editingId);
      if (existingQuote) {
        const matchedClient = storeState.clients.find((c) => c.id === existingQuote.clientId);
        const prefilledItems: DraftItem[] =
          existingQuote.items && existingQuote.items.length > 0
            ? existingQuote.items.map((item) => ({
              id: item.id || crypto.randomUUID(),
              serviceId: item.serviceId ?? undefined,
              description: item.description || "",
              quantity: Number(item.quantity) || 1,
              unitPrice: Math.round(Number(item.unitPrice) || 0),
              total: Math.round(Number(item.total) || 0),
            }))
            : [{ id: "1", description: "", quantity: 1, unitPrice: 0, total: 0 }];

        return {
          selectedClient: matchedClient || {
            id: existingQuote.clientId,
            name: existingQuote.clientName,
            email: existingQuote.clientEmail || null,
            phone: "",
            address: "",
          },
          items: prefilledItems,
          quoteDate: normalizeDateValue(existingQuote.date, todayStr),
          discount: Math.round(Number(existingQuote.discount) || 0),
          notes: existingQuote.notes || "",
          subject: existingQuote.subject || "",
          validUntil: normalizeDateValue(existingQuote.validUntil, ""),
          status: (existingQuote.status || "EN_ATTENTE") as Quote["status"],
        };
      }
    }

    return {
      selectedClient: null as Client | null,
      items: [{ id: "1", description: "", quantity: 1, unitPrice: 0, total: 0 }] as DraftItem[],
      quoteDate: todayStr,
      discount: 0,
      notes: settings.mentionsLegales || "",
      subject: "",
      validUntil: next30Str,
      status: "EN_ATTENTE" as Quote["status"],
    };
  });

  const { selectedClient, items, quoteDate, discount, notes, subject, validUntil, status } = localDraft;

  const hasUserEditedRef = React.useRef(false);

  const updateDraft = React.useCallback(<K extends keyof typeof localDraft>(field: K, val: (typeof localDraft)[K]) => {
    hasUserEditedRef.current = true;
    setLocalDraft((prev) => ({ ...prev, [field]: val }));
  }, []);

  const setItems = React.useCallback((newItems: DraftItem[] | ((prev: DraftItem[]) => DraftItem[])) => {
    hasUserEditedRef.current = true;
    setLocalDraft((prev) => ({
      ...prev,
      items: typeof newItems === "function" ? newItems(prev.items) : newItems,
    }));
  }, []);

  const isDirty = React.useMemo(() => {
    if (!isNew) return false;
    return !!(selectedClient || items.some((it) => it.description || it.unitPrice > 0));
  }, [isNew, selectedClient, items]);

  const { guardNavigation } = useUnsavedChangesGuard({ isDirty });

  const handleBackSafe = () => {
    guardNavigation(onBack);
  };

  const handleSaveDraft = () => {
    const stockWarnings: string[] = [];
    for (const item of items) {
      const matched = services.find(
        (s) =>
          (item.serviceId && s.id === item.serviceId) ||
          (item.description && s.name.toLowerCase() === item.description.trim().toLowerCase())
      );
      if (matched && Boolean(matched.trackStock)) {
        const avail = Number(matched.stockQuantity ?? 0);
        if (Number(item.quantity) > avail) {
          stockWarnings.push(`${matched.name} (${item.quantity}/${avail})`);
        }
      }
    }
    setQuoteDraft(localDraft);
    if (stockWarnings.length > 0) {
      toast.warning(
        `Brouillon enregistré avec alerte de stock : ${stockWarnings.join(", ")}.`
      );
    } else {
      toast.success("Brouillon enregistré temporairement.");
    }
  };

  const initialMentionsLegales = React.useRef(settings.mentionsLegales);

  const nextQuoteNumber = React.useMemo(() => {
    if (editingId) {
      const existing = quotes.find((q) => q.id === editingId);
      if (existing?.number) return existing.number;
    }
    const year = (quoteDate && /^\d{4}/.test(quoteDate))
      ? quoteDate.slice(0, 4)
      : String(new Date().getFullYear());
    const prefix = (settings.quotePrefix || "DEV-").replace(/-$/, "");
    const code = settings.companyCode || "GM";
    let maxSeq = 0;
    for (const q of quotes) {
      if (!q.number) continue;
      if (q.number.endsWith(`/${year}`) || (q.date && q.date.startsWith(year))) {
        const m = q.number.match(/(\d{3,})\//);
        if (m) {
          const seq = parseInt(m[1], 10);
          if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
        }
      }
    }
    return `${prefix}-${String(maxSeq + 1).padStart(3, "0")}/${code}/${year}`;
  }, [editingId, quotes, quoteDate, settings.quotePrefix, settings.companyCode]);

  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [successModalData, setSuccessModalData] = React.useState<any>(null);
  const [showSuccessModal, setShowSuccessModal] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const submitLockRef = React.useRef(false);
  const getInitialTaxFlags = () => {
    if (editingId) {
      const cachedQuote = useStore.getState().quotes.find((q) => q.id === editingId);
      if (cachedQuote && cachedQuote.subtotal > 0) {
        return {
          css: (cachedQuote.cssAmount ?? 0) > 0,
          tps: (cachedQuote.tpsAmount ?? 0) > 0,
          tva: (cachedQuote.tvaAmount ?? 0) > 0,
        };
      }
    }
    return { css: true, tps: false, tva: true };
  };

  const initialTaxFlags = React.useMemo(getInitialTaxFlags, [editingId]);
  const [applyCss, setApplyCss] = React.useState<boolean>(initialTaxFlags.css);
  const [applyTps, setApplyTps] = React.useState<boolean>(initialTaxFlags.tps);
  const [applyTva, setApplyTva] = React.useState<boolean>(initialTaxFlags.tva);

  React.useEffect(() => {
    const blankDraft = {
      selectedClient: null,
      items: [{ id: "1", description: "", quantity: 1, unitPrice: 0, total: 0 }],
      quoteDate: new Date().toISOString().split("T")[0],
      discount: 0,
      notes: initialMentionsLegales.current || "",
      subject: "",
      validUntil: (() => {
        const d = new Date();
        d.setDate(d.getDate() + 30);
        return d.toISOString().split("T")[0];
      })(),
      status: "EN_ATTENTE" as Quote["status"],
    };

    const applyCopilotPrefill = (prefill: CopilotDraftPrefill) => {
      setLocalDraft({
        ...blankDraft,
        selectedClient: prefill.selectedClient
          ? {
              id: prefill.selectedClient.id,
              name: prefill.selectedClient.name,
              email: prefill.selectedClient.email || null,
              phone: prefill.selectedClient.phone || "",
              address: prefill.selectedClient.address || "",
              nif: prefill.selectedClient.nif || undefined,
              rccm: prefill.selectedClient.rccm || undefined,
            }
          : null,
        items:
          prefill.items.length > 0
            ? prefill.items.map((it) => ({
                id: it.id || crypto.randomUUID(),
                serviceId: it.serviceId,
                description: it.description,
                quantity: Number(it.quantity) || 1,
                unitPrice: Math.round(Number(it.unitPrice) || 0),
                total: Math.round(Number(it.total) || 0),
              }))
            : blankDraft.items,
        subject: prefill.subject || blankDraft.subject,
        notes: prefill.notes || blankDraft.notes,
      });
    };

    const win = typeof window !== "undefined" ? (window as CopilotQuoteWindow) : null;
    let clearPrefillTimer: ReturnType<typeof setTimeout> | null = null;

    if (isNew) {
      clearQuoteDraft();
      const pendingPrefill = win?.__facturierCopilotQuotePrefill;
      if (pendingPrefill && pendingPrefill.kind === "quote") {
        applyCopilotPrefill(pendingPrefill);
        clearPrefillTimer = setTimeout(() => {
          if (win) delete win.__facturierCopilotQuotePrefill;
        }, 300);
      } else {
        setLocalDraft(blankDraft);
      }
      setApplyCss(true);
      setApplyTps(false);
      setApplyTva(true);
      setSuccessModalData(null);
      setShowSuccessModal(false);
      setPreviewOpen(false);
    }

    const onCopilotPrefill = (event: Event) => {
      const detail = (event as CustomEvent<CopilotDraftPrefill>).detail;
      if (isNew && detail && detail.kind === "quote") {
        applyCopilotPrefill(detail);
      }
    };
    if (win) {
      win.addEventListener("facturier:copilot-prefill", onCopilotPrefill);
    }

    return () => {
      if (clearPrefillTimer) clearTimeout(clearPrefillTimer);
      if (win) {
        win.removeEventListener("facturier:copilot-prefill", onCopilotPrefill);
      }
      if (isNew) {
        clearQuoteDraft();
        setLocalDraft(blankDraft);
      }
    };
  }, [isNew, editingId, clearQuoteDraft]);

  const onBackRef = React.useRef(onBack);
  onBackRef.current = onBack;
  const loadedQuoteIdRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!editingId) {
      loadedQuoteIdRef.current = null;
      hasUserEditedRef.current = false;
      return;
    }

    let isMounted = true;
    // Hydrate tax toggles immediately from cached store quote if already available
    const cachedQuote = useStore.getState().quotes.find((q) => q.id === editingId);
    if (cachedQuote && cachedQuote.subtotal > 0 && !hasUserEditedRef.current) {
      setApplyCss((cachedQuote.cssAmount ?? 0) > 0);
      setApplyTps((cachedQuote.tpsAmount ?? 0) > 0);
      setApplyTva((cachedQuote.tvaAmount ?? 0) > 0);
    }

    if (loadedQuoteIdRef.current === editingId) return;

    const fetchQuote = async () => {
      try {
        const response = await getQuoteById(editingId);
        if (!isMounted) return;
        if (!response.success || !response.data) {
          toast.error(response.error || "Devis introuvable ou supprimé");
          onBackRef.current();
          return;
        }

        loadedQuoteIdRef.current = editingId;
        if (hasUserEditedRef.current) return;

        const data = response.data;
        const storeClients = useStore.getState().clients;
        const normalizedItems: DraftItem[] =
          data.items && data.items.length > 0
            ? data.items.map((item) => ({
              id: item.id || crypto.randomUUID(),
              serviceId: item.serviceId ?? undefined,
              description: item.description || "",
              quantity: Number(item.quantity) || 1,
              unitPrice: Math.round(Number(item.unitPrice) || 0),
              total: Math.round(Number(item.total) || 0),
            }))
            : [{ id: "1", description: "", quantity: 1, unitPrice: 0, total: 0 }];

        setLocalDraft({
          selectedClient: storeClients.find((c) => c.id === data.clientId) || {
            id: data.clientId,
            name: data.clientName,
            email: data.clientEmail || null,
            phone: "",
            address: "",
          },
          items: normalizedItems,
          quoteDate: normalizeDateValue(data.date, ""),
          validUntil: normalizeDateValue(data.validUntil, ""),
          subject: data.subject || "",
          discount: Math.round(Number(data.discount) || 0),
          notes: data.notes || "",
          status: data.status,
        });
        if (data.subtotal > 0) {
          setApplyCss((data.cssAmount ?? 0) > 0);
          setApplyTps((data.tpsAmount ?? 0) > 0);
          setApplyTva((data.tvaAmount ?? 0) > 0);
        }
      } catch {
        if (isMounted && !useStore.getState().quotes.some((q) => q.id === editingId)) {
          toast.error("Impossible de charger le devis — vérifiez la connexion locale");
          onBackRef.current();
        }
      }
    };

    fetchQuote();

    return () => {
      isMounted = false;
    };
  }, [editingId]);

  React.useEffect(() => {
    if (!editingId) return;
    setLocalDraft((prev) => {
      if (!prev.selectedClient) return prev;
      const matched = clients.find((c) => c.id === prev.selectedClient!.id);
      if (!matched) return prev;
      if (
        prev.selectedClient.phone === matched.phone &&
        prev.selectedClient.address === matched.address &&
        prev.selectedClient.nif === matched.nif &&
        prev.selectedClient.rccm === matched.rccm &&
        prev.selectedClient.email === matched.email &&
        prev.selectedClient.name === matched.name
      ) {
        return prev;
      }
      return { ...prev, selectedClient: matched };
    });
  }, [editingId, clients]);

  const updateItem = (itemId: string, field: keyof DraftItem, value: string | number) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          const updated = { ...item, [field]: value };
          if (field === "quantity" || field === "unitPrice") {
            if (field === "quantity") updated.quantity = Math.max(0.01, Number(updated.quantity) || 1);
            if (field === "unitPrice") updated.unitPrice = Math.round(Number(updated.unitPrice) || 0);
            if (Number(updated.unitPrice) < 0) updated.unitPrice = 0;
            updated.total = computeItemTotal(Number(updated.quantity), Number(updated.unitPrice));
          }

          if (field === "description" && typeof value === "string") {
            const matchedService = services.find(
              (s) => s.name.toLowerCase() === value.toLowerCase()
            );
            if (matchedService) {
              updated.serviceId = matchedService.id;
              updated.unitPrice = matchedService.unitPrice;
              updated.total = computeItemTotal(Number(updated.quantity), updated.unitPrice);
            }
          }

          return updated;
        }
        return item;
      })
    );
  };

  const addItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        description: "",
        quantity: 1,
        unitPrice: 0,
        total: 0,
      },
    ]);
  };

  const removeItem = (id: string) => {
    if (items.length > 1) {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }
  };

  const { subtotal, netHT, cssAmount, taxBase, tpsAmount, tvaAmount, total } = computeTotals(
    items.map((item) => ({ quantity: Number(item.quantity) || 0, unitPrice: Number(item.unitPrice) || 0 })),
    discount,
    {
      tvaRate: settings.tvaRate || 18,
      tpsRate: settings.tpsRate || 9.5,
      cssRate: settings.cssRate || 1,
      applyCss,
      applyTps,
      applyTva,
    }
  );

  const handleSave = async (targetStatus: Quote["status"] = "EN_ATTENTE") => {
    if (isSubmitting || submitLockRef.current) return;

    if (!selectedClient) {
      toast.error("Veuillez sélectionner un client");
      return;
    }

    if (
      selectedClient.status === "inactive" ||
      selectedClient.status === "Inactif" ||
      (selectedClient as any).isActive === false
    ) {
      toast.error(
        "Ce client est actuellement inactif. Veuillez le réactiver dans la fiche Clients avant d'émettre un document."
      );
      return;
    }

    if (!quoteDate || !quoteDate.trim()) {
      toast.error("La date d'émission est requise");
      return;
    }

    if (
      items.length === 0 ||
      items.some(
        (item) => !item.description?.trim() || Number(item.quantity) <= 0 || Number(item.unitPrice) < 0
      )
    ) {
      toast.error("Veuillez renseigner correctement toutes les lignes (description, quantité > 0 et prix unitaire >= 0)");
      return;
    }

    if (status === "CONVERTI") {
      toast.error("Ce devis a été converti en facture. L'édition est verrouillée.");
      return;
    }

    // Contrôle d'unicité stricte des prestations sur le devis
    const seenServices = new Set<string>();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const lineNum = i + 1;
      const key = it.serviceId ? String(it.serviceId).trim() : (it.description ? it.description.trim().toLowerCase() : "");
      if (key) {
        if (seenServices.has(key)) {
          toast.error(`Un même service ne peut pas être ajouté plusieurs fois sur le devis (Ligne ${lineNum}). Veuillez regrouper la quantité sur une seule ligne.`);
          return;
        }
        seenServices.add(key);
      }
    }

    const stockWarnings: string[] = [];
    for (const item of items) {
      const matched = services.find(
        (s) =>
          (item.serviceId && s.id === item.serviceId) ||
          (item.description && s.name.toLowerCase() === item.description.trim().toLowerCase())
      );
      if (matched && Boolean(matched.trackStock)) {
        const avail = Number(matched.stockQuantity ?? 0);
        if (Number(item.quantity) > avail) {
          stockWarnings.push(`${matched.name} (demandé: ${item.quantity}, dispo: ${avail})`);
        }
      }
    }
    if (stockWarnings.length > 0) {
      toast.warning(
        `Avertissement de stock : ${stockWarnings.join(", ")}. Le devis est enregistré mais nécessitera un réapprovisionnement avant conversion en facture.`
      );
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      const payload: QuoteCreateRequest = {
        clientId: selectedClient.id,
        clientName: selectedClient.name,
        clientEmail: selectedClient.email || null,
        date: quoteDate,
        items: items.map((it) => ({
          id: it.id,
          serviceId: it.serviceId || null,
          description: it.description.trim(),
          quantity: Number(it.quantity) || 1,
          unitPrice: Math.max(0, Math.round(Number(it.unitPrice) || 0)),
        })),
        notes: notes?.trim() || undefined,
        subject: subject?.trim() || undefined,
        validUntil: validUntil && validUntil.trim() !== "" ? validUntil.trim() : null,
        discount: Math.max(0, Math.round(Number(discount) || 0)),
        applyCss,
        applyTps,
        applyTva,
      };

      const response = editingId
        ? await updateQuote(editingId, payload)
        : await createQuote(payload);

      if (!response.success) throw new Error(response.error || "Failed to save quote");

      const createdSnapshot = {
        id: response.data?.id || editingId || crypto.randomUUID(),
        number: (response.data as any)?.number || nextQuoteNumber,
        clientId: selectedClient.id,
        clientName: selectedClient.name,
        clientEmail: selectedClient.email || null,
        client: {
          id: selectedClient.id,
          name: selectedClient.name,
          address: selectedClient.address || "",
          phone: selectedClient.phone || "",
          email: selectedClient.email || "",
          nif: selectedClient.nif || "",
          rccm: selectedClient.rccm || "",
        },
        date: quoteDate,
        validUntil: validUntil && validUntil.trim() !== "" ? validUntil.trim() : null,
        subject: subject || "",
        items: items.map((it) => {
          const q = Number(it.quantity) || 1;
          const p = Math.round(Number(it.unitPrice) || 0);
          return {
            id: it.id || crypto.randomUUID(),
            serviceId: it.serviceId || null,
            description: it.description || "",
            quantity: q,
            unitPrice: p,
            total: Math.round(q * p),
          };
        }),
        subtotal: Number.isFinite(subtotal) ? subtotal : 0,
        discount: Number.isFinite(discount) ? discount : 0,
        taxBase: Number.isFinite(taxBase) ? taxBase : 0,
        tpsAmount: Number.isFinite(tpsAmount) ? tpsAmount : 0,
        tvaAmount: Number.isFinite(tvaAmount) ? tvaAmount : 0,
        cssAmount: Number.isFinite(cssAmount) ? cssAmount : 0,
        total: Number.isFinite(total) ? total : 0,
        notes: notes || "",
        status: "draft" as Quote["status"],
        createdAt: new Date().toISOString(),
      };

      const newQuotes = await getQuotes();
      if (newQuotes.success && newQuotes.data) {
        setQuotes(newQuotes.data);
      }
      clearQuoteDraft();
      if (!editingId) {
        setSuccessModalData(createdSnapshot);
        setShowSuccessModal(true);
      } else {
        toast.success("Devis mis à jour avec succès");
        onBackRef.current();
      }
    } catch (error) {
      console.error("[QuoteEditor] handleSave error:", error);
      toast.error("Erreur lors de l'enregistrement du devis");
    } finally {
      setIsSubmitting(false);
      submitLockRef.current = false;
    }
  };


  // Raccourci ergonomique Ctrl+S / Cmd+S
  useKeyboardShortcuts({
    onSave: () => handleSave("EN_ATTENTE"),
    onEscape: handleBackSafe,
  });

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col h-full overflow-hidden">
      {/* Zone Haute Fixe : En-tête */}
      <div className="shrink-0 pb-4 border-b border-border bg-background z-10">
        <QuoteEditorHeader
          editingId={editingId}
          status={status}
          docNumber={nextQuoteNumber}
          onBackSafe={handleBackSafe}
        />
      </div>

      {/* Zone Corps Défilable */}
      <div className="flex-1 overflow-y-auto min-h-0 pt-4 pr-4 pb-8 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <DocumentCommercialHeader
              type="devis"
              client={selectedClient}
              onSelectClient={(c) => updateDraft("selectedClient", c)}
              clients={clients}
              docDate={quoteDate || ""}
              onDocDateChange={(d) => updateDraft("quoteDate", d)}
              secondaryDate={validUntil || ""}
              onSecondaryDateChange={(d) => updateDraft("validUntil", d)}
              secondaryDateLabel="Date de validité"
              subject={subject || ""}
              onSubjectChange={(s) => updateDraft("subject", s)}
              disabled={status === "CONVERTI"}
            />

            <EditorItemsTable
              items={items}
              services={services}
              onUpdateItem={updateItem}
              onAddItem={addItem}
              onRemoveItem={removeItem}
              isSubmitting={isSubmitting || status === "CONVERTI"}
            />

            <QuoteNotesCard
              notes={notes || ""}
              onChange={(val) => updateDraft("notes", val)}
              disabled={status === "CONVERTI" || isSubmitting}
            />
          </div>

          <div className="space-y-6 sticky top-6">
            <FiscalSummaryCard
              subtotal={subtotal}
              discount={discount}
              onDiscountChange={(d) => updateDraft("discount", d)}
              netHT={netHT}
              cssAmount={cssAmount}
              taxBase={taxBase}
              tpsAmount={tpsAmount}
              tvaAmount={tvaAmount}
              total={total}
              cssRate={settings.cssRate || 1}
              tpsRate={settings.tpsRate || 9.5}
              tvaRate={settings.tvaRate || 18}
              applyCss={applyCss}
              onApplyCssChange={setApplyCss}
              applyTps={applyTps}
              onApplyTpsChange={setApplyTps}
              applyTva={applyTva}
              onApplyTvaChange={setApplyTva}
              isSubmitting={isSubmitting || status === "CONVERTI"}
              canPreview={!!selectedClient}
              onPreview={() => setPreviewOpen(true)}
              onSave={() => handleSave("EN_ATTENTE")}
              saveLabel={status === "CONVERTI" ? "Devis Converti (Lecture seule)" : "Enregistrer le Devis (Ctrl+S)"}
              onSaveDraft={isNew ? async () => handleSaveDraft() : undefined}
            />
          </div>
        </div>
      </div>

      {previewOpen && selectedClient && (
        <FullScreenDocumentViewer
          type="devis"
          title={successModalData ? `Devis ${successModalData.number}` : `Aperçu - Devis ${nextQuoteNumber}`}
          onClose={() => {
            setPreviewOpen(false);
            if (successModalData) onBack();
          }}
          data={successModalData ? (successModalData as any) : {
            id: editingId || "draft",
            number: nextQuoteNumber,
            clientId: selectedClient.id,
            clientName: selectedClient.name,
            clientEmail: selectedClient.email,
            date: quoteDate,
            validUntil,
            subject,
            items: items as DraftItem[],
            subtotal,
            discount,
            taxBase,
            tpsAmount,
            tvaAmount,
            cssAmount,
            total,
            notes,
            status: "draft",
            createdAt: new Date().toISOString(),
          } as unknown as Quote}
        />
      )}

      <CreationSuccessModal
        isOpen={showSuccessModal}
        onOpenChange={(open) => {
          setShowSuccessModal(open);
          if (!open) onBack();
        }}
        title="Devis enregistré avec succès"
        subtitle={`La proposition commerciale ${successModalData?.number || ""} a été créée avec succès.`}
        details={[
          { label: "Numéro de devis", value: <span className="font-mono font-bold text-foreground">{successModalData?.number || "—"}</span> },
          { label: "Client destinataire", value: successModalData?.clientName || selectedClient?.name || "—" },
          { label: "Date d'émission", value: formatDate(successModalData?.date || quoteDate) },
          { label: "Validité de l'offre", value: formatDate(successModalData?.validUntil || validUntil) },
          { label: "Total Estimé TTC", value: formatCurrency(successModalData?.total || total), isAmount: true },
        ]}
        onClose={() => {
          setShowSuccessModal(false);
          onBack();
        }}
        onPreview={() => {
          setShowSuccessModal(false);
          setPreviewOpen(true);
        }}
        previewLabel="Aperçu Devis"
      />
    </motion.div>
  );
}
