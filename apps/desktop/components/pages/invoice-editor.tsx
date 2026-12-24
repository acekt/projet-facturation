"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@workspace/ui/components/card";
import { DatePicker } from "@workspace/ui/components/date-picker";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { Textarea } from "@workspace/ui/components/textarea";
import { useStore, type DraftItem, type Invoice, type Client } from "@/lib/store";
import { toast } from "sonner";
import { FullScreenDocumentViewer } from "@/components/fullscreen-document-viewer";
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal";
import { computeTotals, computeItemTotal } from "@/lib/math-logic";
import { formatCurrency, formatDate } from "@/lib/utils";
import { getInvoiceById, createInvoice, updateInvoice, getInvoices, getProvisionalInvoiceNumber } from "@/app/actions/invoice.actions";
import { DocumentCommercialHeader } from "@/components/editor/DocumentCommercialHeader";
import { EditorItemsTable } from "@/components/editor/EditorItemsTable";
import { FiscalSummaryCard } from "@/components/editor/FiscalSummaryCard";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type { CopilotDraftPrefill } from "@/app/actions/ai-copilot.actions";

interface CopilotInvoiceWindow extends Window {
  __facturierCopilotInvoicePrefill?: CopilotDraftPrefill;
}

interface InvoiceEditorProps {
  onBack: () => void;
  editingId?: string | null;
}

export function InvoiceEditor({ onBack, editingId }: InvoiceEditorProps) {
  const clients = useStore((state) => state.clients);
  const settings = useStore((state) => state.settings);
  const invoices = useStore((state) => state.invoices);
  const setInvoices = useStore((state) => state.setInvoices);
  const services = useStore((state) => state.services);
  const clearInvoiceDraft = useStore((state) => state.clearInvoiceDraft);

  const isNew = !editingId;
  const initMentionsRef = React.useRef(settings.mentionsLegales);

  const normalizeDateValue = (value?: string | null, fallback = "") => {
    if (!value) return fallback;
    const trimmed = String(value).trim();
    const isoPrefix = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoPrefix) return isoPrefix[1];
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? fallback : parsed.toISOString().split("T")[0];
  };

  const [existingInvoiceStatus, setExistingInvoiceStatus] = React.useState<string | null>(() => {
    if (!editingId) return null;
    return useStore.getState().invoices.find((inv) => inv.id === editingId)?.status || null;
  });

  const isDraftRecord = !existingInvoiceStatus || ["draft", "DRAFT", "BROUILLON"].includes(existingInvoiceStatus);
  const isImmutableFinalized = Boolean(editingId && !isDraftRecord);

  const [localDraft, setLocalDraft] = React.useState(() => {
    const today = new Date();
    const todayStr = today.toISOString().split("T")[0];

    if (editingId) {
      const storeState = useStore.getState();
      const existingInvoice = storeState.invoices.find((inv) => inv.id === editingId);
      if (existingInvoice) {
        const matchedClient = storeState.clients.find((c) => c.id === existingInvoice.clientId);
        const prefilledItems: DraftItem[] =
          existingInvoice.items && existingInvoice.items.length > 0
            ? existingInvoice.items.map((item) => ({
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
            id: existingInvoice.clientId,
            name: existingInvoice.clientName,
            email: existingInvoice.clientEmail,
            phone: "",
            address: "",
          },
          items: prefilledItems,
          invoiceDate: normalizeDateValue(existingInvoice.date, todayStr),
          dueDate: normalizeDateValue(existingInvoice.dueDate, ""),
          discount: Math.round(Number(existingInvoice.discount) || 0),
          notes: existingInvoice.notes || "",
          subject: existingInvoice.subject || "",
        };
      }
    }

    return {
      selectedClient: null as Client | null,
      items: [{ id: "1", description: "", quantity: 1, unitPrice: 0, total: 0 }] as DraftItem[],
      invoiceDate: todayStr,
      dueDate: "",
      discount: 0,
      notes: initMentionsRef.current || "",
      subject: "",
    };
  });

  const selectedClient = localDraft.selectedClient;
  const items = localDraft.items;
  const invoiceDate = localDraft.invoiceDate;
  const dueDate = localDraft.dueDate;
  const discount = localDraft.discount;
  const notes = localDraft.notes;
  const subject = localDraft.subject;

  const hasUserEditedRef = React.useRef(false);

  const setSelectedClient = (client: Client | null) => {
    hasUserEditedRef.current = true;
    setLocalDraft((prev) => ({ ...prev, selectedClient: client }));
  };
  const setDiscount = (val: number) => {
    hasUserEditedRef.current = true;
    setLocalDraft((prev) => ({ ...prev, discount: val }));
  };
  const setNotes = (val: string) => {
    hasUserEditedRef.current = true;
    setLocalDraft((prev) => ({ ...prev, notes: val }));
  };
  const setSubject = (val: string) => {
    hasUserEditedRef.current = true;
    setLocalDraft((prev) => ({ ...prev, subject: val }));
  };
  const setInvoiceDate = (val: string) => {
    hasUserEditedRef.current = true;
    setLocalDraft((prev) => ({ ...prev, invoiceDate: val }));
  };
  const setDueDate = (val: string) => {
    hasUserEditedRef.current = true;
    setLocalDraft((prev) => ({ ...prev, dueDate: val }));
  };
  const setItems = (newItems: DraftItem[] | ((prev: DraftItem[]) => DraftItem[])) => {
    hasUserEditedRef.current = true;
    setLocalDraft((prev) => ({
      ...prev,
      items: typeof newItems === "function" ? newItems(prev.items) : newItems,
    }));
  };

  const isDirty = React.useMemo(() => {
    if (!isNew) return false;
    return !!(selectedClient || items.some((it) => it.description || it.unitPrice > 0));
  }, [isNew, selectedClient, items]);

  const { guardNavigation } = useUnsavedChangesGuard({ isDirty });

  const handleBackSafe = () => {
    guardNavigation(() => onBackRef.current());
  };

  // Mission 09, lot 3 : « Enregistrer Brouillon » crée un vrai brouillon sur le serveur (référence provisoire BRO-…,
  // aucun numéro définitif consommé). Il n'est plus seulement gardé dans le stockage du poste, où il était perdu
  // à la réouverture de l'éditeur.

  // ADR-0102 : le « N° prévisionnel » vient du serveur, qui applique le même calcul que l'émission (numéros
  // déjà pris sautés, factures supprimées comprises). Le calcul local ci-dessous ne sert qu'en attendant la réponse.
  const [serverNextNumber, setServerNextNumber] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (editingId) return;
    let cancelled = false;
    getProvisionalInvoiceNumber(invoiceDate || null)
      .then((res) => { if (!cancelled) setServerNextNumber(res?.success && res.data ? res.data : null); })
      .catch(() => { if (!cancelled) setServerNextNumber(null); });
    return () => { cancelled = true; };
  }, [editingId, invoiceDate, invoices.length]);

  const nextInvoiceNumber = React.useMemo(() => {
    if (editingId) {
      const existing = invoices.find((inv) => inv.id === editingId);
      if (existing?.number) return existing.number;
    }
    if (!editingId && serverNextNumber) return serverNextNumber;
    const year = (invoiceDate && /^\d{4}/.test(invoiceDate))
      ? invoiceDate.slice(0, 4)
      : String(new Date().getFullYear());
    const prefix = (settings.invoicePrefix || "FAC-").replace(/-$/, "");
    const code = settings.companyCode || "GM";
    let maxSeq = 0;
    for (const inv of invoices) {
      if (!inv.number) continue;
      if (inv.number.endsWith(`/${year}`) || (inv.date && inv.date.startsWith(year))) {
        const m = inv.number.match(/(\d{3,})\//);
        if (m) {
          const seq = parseInt(m[1], 10);
          if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
        }
      }
    }
    return `${prefix}-${String(maxSeq + 1).padStart(3, "0")}/${code}/${year}`;
  }, [editingId, serverNextNumber, invoices, invoiceDate, settings.invoicePrefix, settings.companyCode]);

  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [successModalData, setSuccessModalData] = React.useState<any>(null);
  const [showSuccessModal, setShowSuccessModal] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const submitLockRef = React.useRef(false);

  const initialTaxFlags = React.useMemo(() => {
    if (editingId) {
      const cachedInvoice = useStore.getState().invoices.find((inv) => inv.id === editingId);
      if (cachedInvoice && cachedInvoice.subtotal > 0) {
        return {
          css: (cachedInvoice.cssAmount ?? 0) > 0,
          tps: (cachedInvoice.tpsAmount ?? 0) > 0,
          tva: (cachedInvoice.tvaAmount ?? 0) > 0,
        };
      }
    }
    return { css: true, tps: false, tva: true };
  }, [editingId]);

  const [applyCss, setApplyCss] = React.useState<boolean>(initialTaxFlags.css);
  const [applyTps, setApplyTps] = React.useState<boolean>(initialTaxFlags.tps);
  const [applyTva, setApplyTva] = React.useState<boolean>(initialTaxFlags.tva);

  React.useEffect(() => {
    const blankDraft = {
      selectedClient: null,
      items: [{ id: "1", description: "", quantity: 1, unitPrice: 0, total: 0 }],
      invoiceDate: new Date().toISOString().split("T")[0],
      dueDate: "",
      discount: 0,
      notes: initMentionsRef.current || "",
      subject: "",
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

    const win = typeof window !== "undefined" ? (window as CopilotInvoiceWindow) : null;
    let clearPrefillTimer: ReturnType<typeof setTimeout> | null = null;

    if (isNew) {
      clearInvoiceDraft();
      const pendingPrefill = win?.__facturierCopilotInvoicePrefill;
      if (pendingPrefill && pendingPrefill.kind === "invoice") {
        applyCopilotPrefill(pendingPrefill);
        clearPrefillTimer = setTimeout(() => {
          if (win) delete win.__facturierCopilotInvoicePrefill;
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
      if (isNew && detail && detail.kind === "invoice") {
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
        clearInvoiceDraft();
        setLocalDraft(blankDraft);
      }
    };
  }, [isNew, editingId, clearInvoiceDraft]);

  const onBackRef = React.useRef(onBack);
  onBackRef.current = onBack;
  const loadedInvoiceIdRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!editingId) {
      loadedInvoiceIdRef.current = null;
      hasUserEditedRef.current = false;
      return;
    }

    let isMounted = true;
    const cachedInvoice = useStore.getState().invoices.find((inv) => inv.id === editingId);
    if (cachedInvoice && !hasUserEditedRef.current) {
      setExistingInvoiceStatus(cachedInvoice.status || null);
      if (cachedInvoice.subtotal > 0) {
        setApplyCss((cachedInvoice.cssAmount ?? 0) > 0);
        setApplyTps((cachedInvoice.tpsAmount ?? 0) > 0);
        setApplyTva((cachedInvoice.tvaAmount ?? 0) > 0);
      }
    }

    if (loadedInvoiceIdRef.current === editingId) return;

    const fetchInvoice = async () => {
      try {
        const response = await getInvoiceById(editingId);
        if (!isMounted) return;
        if (!response.success || !response.data) {
          toast.error(response.error || "Facture introuvable ou supprimée");
          onBackRef.current();
          return;
        }

        loadedInvoiceIdRef.current = editingId;
        const data = response.data;
        setExistingInvoiceStatus(data.status || null);
        if (hasUserEditedRef.current) return;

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
            email: data.clientEmail,
            phone: "",
            address: "",
          },
          items: normalizedItems,
          invoiceDate: normalizeDateValue(data.date, ""),
          dueDate: normalizeDateValue(data.dueDate, ""),
          discount: Math.round(Number(data.discount) || 0),
          notes: data.notes || "",
          subject: data.subject || "",
        });
        if (data.subtotal > 0) {
          setApplyCss((data.cssAmount ?? 0) > 0);
          setApplyTps((data.tpsAmount ?? 0) > 0);
          setApplyTva((data.tvaAmount ?? 0) > 0);
        }
      } catch {
        if (isMounted && !useStore.getState().invoices.some((inv) => inv.id === editingId)) {
          toast.error("Impossible de charger la facture — vérifiez la connexion au serveur");
          onBackRef.current();
        }
      }
    };

    fetchInvoice();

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

  const handleSave = async (status: Invoice["status"] = "UNPAID") => {
    if (isSubmitting || submitLockRef.current) return;

    if (!selectedClient) {
      toast.error("Veuillez sélectionner un client");
      return;
    }

    if (selectedClient.status === 'inactive' || selectedClient.status === 'Inactif' || (selectedClient as any).isActive === false) {
      toast.error("Ce client est actuellement inactif. Veuillez le réactiver dans la fiche Clients avant d'émettre un document.");
      return;
    }

    if (items.some((item) => !item.description || item.quantity <= 0 || item.unitPrice < 0)) {
      toast.error("Veuillez remplir correctement tous les articles");
      return;
    }

    // Contrôle d'unicité stricte des services sur le document
    const seenServices = new Set<string>();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const lineNum = i + 1;
      const key = it.serviceId ? String(it.serviceId).trim() : (it.description ? it.description.trim().toLowerCase() : "");
      if (key) {
        if (seenServices.has(key)) {
          toast.error(`Un même service ne peut pas être ajouté plusieurs fois sur le document (Ligne ${lineNum}). Veuillez regrouper la quantité sur une seule ligne.`);
          return;
        }
        seenServices.add(key);
      }
    }

    const isDraft = status === "draft" || (status as string) === "BROUILLON" || (status as string) === "DRAFT";
    if (!isDraft) {
      const qtyByService = new Map<string, number>();
      for (const item of items) {
        const service = services.find(
          (s) =>
            (item.serviceId && s.id === item.serviceId) ||
            (item.description && s.name.toLowerCase() === item.description.trim().toLowerCase())
        );
        if (service && Boolean(service.trackStock) === true) {
          qtyByService.set(service.id, (qtyByService.get(service.id) || 0) + Number(item.quantity || 0));
        }
      }
      for (const [svcId, reqQty] of qtyByService.entries()) {
        const s = services.find((x) => x.id === svcId);
        const curStock = Number(s?.stockQuantity ?? 0);
        if (reqQty > curStock) {
          toast.error(`Stock insuffisant pour « ${s?.name || "cet article"} » : quantité demandée (${reqQty}) > stock disponible (${curStock}). Validation impossible.`);
          return;
        }
      }
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      if (isImmutableFinalized) {
        throw new Error("Une facture générée est strictement immuable et ne peut pas être modifiée.");
      }

      const payload = {
        clientId: selectedClient.id,
        clientName: selectedClient.name,
        clientEmail: selectedClient.email && selectedClient.email.trim() !== "" ? selectedClient.email.trim() : null,
        date: invoiceDate,
        dueDate: dueDate && dueDate.trim() !== "" ? dueDate.trim() : undefined,
        items: items.map((it) => ({
          ...it,
          serviceId: it.serviceId || null,
        })),
        notes,
        subject: subject || undefined,
        discount,
        status,
        applyCss,
        applyTps,
        applyTva,
      };

      const response = editingId
        ? await updateInvoice(editingId, payload as any)
        : await createInvoice(payload as any);
      if (!response?.success) throw new Error(response?.error || "Failed to save invoice");

      const createdSnapshot = {
        id: response.data?.id || editingId || crypto.randomUUID(),
        number: response.data?.number || nextInvoiceNumber,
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
        date: invoiceDate,
        dueDate: dueDate && dueDate.trim() !== "" ? dueDate.trim() : invoiceDate,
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
        status: (status || "UNPAID") as Invoice["status"],
        payments: [],
        createdAt: new Date().toISOString(),
      };

      const newInvoices = await getInvoices();
      if (newInvoices.success && newInvoices.data) {
        setInvoices(newInvoices.data);
      }
      void useStore.getState().refreshStockData(true);
      useStore.getState().invalidateLedgerCache();
      clearInvoiceDraft();

      if (isDraft) {
        toast.success(
          editingId
            ? "Brouillon de facture mis à jour avec succès"
            : `Brouillon enregistré (${createdSnapshot.number}). Il recevra son numéro définitif à l'émission.`
        );
        onBackRef.current();
      } else {
        setSuccessModalData(createdSnapshot);
        setShowSuccessModal(true);
      }
    } catch (error) {
      console.error("[InvoiceEditor] handleSave error:", error);
      const msg = error instanceof Error ? error.message : "Erreur lors de l'enregistrement de la facture";
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
      submitLockRef.current = false;
    }
  };


  useKeyboardShortcuts({
    onSave: () => {
      if (!isImmutableFinalized) {
        void handleSave("UNPAID");
      }
    },
    onEscape: handleBackSafe,
  });

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col h-full overflow-hidden">
      {/* Zone Haute Fixe : En-tête */}
      <div className="shrink-0 pb-4 border-b border-border bg-background z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={handleBackSafe} className="cursor-pointer">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Retour
          </Button>
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold text-foreground tracking-tight">
                {editingId
                  ? isImmutableFinalized
                    ? "Facture Validée (Lecture seule)"
                    : "Modifier le Brouillon de Facture"
                  : "Nouvelle Facture"}
              </h1>
              <span className="px-2.5 py-0.5 rounded-md bg-primary/10 border border-primary/20 text-primary font-mono text-xs font-bold">
                {editingId ? `N° ${nextInvoiceNumber}` : `N° prévisionnel : ${nextInvoiceNumber}`}
              </span>
            </div>
            <p className="text-muted-foreground mt-1">
              {editingId
                ? isImmutableFinalized
                  ? "Une facture validée est immuable conformément à la réglementation OHADA."
                  : "Modifiez les lignes ou informations du brouillon avant sa validation officielle."
                : "Créez une facture commerciale (sans devis associé)"}
            </p>
          </div>
        </div>
      </div>

      {/* Zone Corps Défilable */}
      <div className="flex-1 overflow-y-auto min-h-0 pt-4 pr-4 pb-8 space-y-6">

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <DocumentCommercialHeader
              type="facture"
              client={selectedClient}
              onSelectClient={setSelectedClient}
              clients={clients}
              docDate={invoiceDate || ""}
              onDocDateChange={setInvoiceDate}
              secondaryDate={dueDate || ""}
              onSecondaryDateChange={setDueDate}
              secondaryDateLabel="Date d'échéance"
              subject={subject || ""}
              onSubjectChange={setSubject}
              disabled={isSubmitting}
            />

            <EditorItemsTable
              items={items}
              services={services}
              onUpdateItem={updateItem}
              onAddItem={addItem}
              onRemoveItem={removeItem}
              isSubmitting={isSubmitting}
            />

            <Card className="bg-card border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-foreground font-semibold text-base">Notes et Conditions</CardTitle>
              </CardHeader>
              <CardContent>
                <Textarea
                  value={notes || ""}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Indiquez les conditions de règlement, coordonnées bancaires ou toute mention complémentaire..."
                  className="min-h-[90px] resize-y bg-secondary/30 border-border text-sm focus:ring-1"
                  disabled={isSubmitting}
                />
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6 sticky top-6">
            <FiscalSummaryCard
              subtotal={subtotal}
              discount={discount}
              onDiscountChange={setDiscount}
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
              isSubmitting={isSubmitting || isImmutableFinalized}
              canPreview={!!selectedClient}
              onPreview={() => setPreviewOpen(true)}
              onSave={() => handleSave("UNPAID")}
              saveLabel={isNew ? "Générer la Facture (Ctrl+S)" : "Valider la Facture (Ctrl+S)"}
              onSaveDraft={!isImmutableFinalized ? () => handleSave("draft") : undefined}
              saveDraftLabel={isNew ? "Enregistrer Brouillon" : "Enregistrer les modifications (Brouillon)"}
            />
          </div>
        </div>
      </div>

      {previewOpen && selectedClient && (
        <FullScreenDocumentViewer
          type="facture"
          title={successModalData ? `Facture ${successModalData.number}` : `Aperçu - Facture ${nextInvoiceNumber}`}
          onClose={() => {
            setPreviewOpen(false);
            if (successModalData) onBackRef.current();
          }}
          data={successModalData ? (successModalData as any) : {
            id: editingId || "draft",
            number: nextInvoiceNumber,
            clientId: selectedClient.id,
            clientName: selectedClient.name,
            clientEmail: selectedClient.email,
            date: invoiceDate,
            dueDate: dueDate || invoiceDate,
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
            status: (existingInvoiceStatus || "draft") as Invoice["status"],
            payments: [],
            createdAt: new Date().toISOString(),
          } as unknown as Invoice}
        />
      )}

      <CreationSuccessModal
        isOpen={showSuccessModal}
        onOpenChange={(open) => {
          setShowSuccessModal(open);
          if (!open) onBackRef.current();
        }}
        title="Facture enregistrée avec succès"
        subtitle={`La facture officielle ${successModalData?.number || ""} a été enregistrée avec succès.`}
        details={[
          { label: "Numéro de facture", value: <span className="font-mono font-bold text-foreground">{successModalData?.number || "—"}</span> },
          { label: "Client destinataire", value: successModalData?.clientName || selectedClient?.name || "—" },
          { label: "Date d'émission", value: formatDate(successModalData?.date || invoiceDate) },
          { label: "Date d'échéance", value: formatDate(successModalData?.dueDate || dueDate) },
          { label: "Montant Total TTC", value: formatCurrency(successModalData?.total || total), isAmount: true },
        ]}
        onClose={() => {
          setShowSuccessModal(false);
          onBackRef.current();
        }}
        onPreview={() => {
          setShowSuccessModal(false);
          setPreviewOpen(true);
        }}
        previewLabel="Aperçu Facture"
      />
    </motion.div>
  );
}
