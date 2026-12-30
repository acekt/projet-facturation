"use client";

import * as React from "react";
import { CalendarDays, ChevronDown, Plus, UserRoundPlus } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { DatePicker } from "@workspace/ui/components/date-picker";
import { IconBubble } from "@workspace/ui/components/icon-tile";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { PopoverChoice, PopoverHeading } from "@workspace/ui/components/popover-parts";
import { StatusPill } from "@workspace/ui/components/status-badge";
import type { Client } from "@/lib/store";
import { FieldRow } from "@/components/features/common/FieldRow";
import { QuickChoices } from "@/components/features/common/QuickChoices";
import { SearchPicker } from "@/components/features/common/SearchPicker";
import { ClientFormDialog, EMPTY_CLIENT_FORM, toClientPayload, type ClientFormData } from "@/components/pages/clients/ClientFormDialog";
import { ClientAvatar, isInactiveClient } from "@/components/pages/clients/ClientViews";
import { cn, formatDate, getLocalTodayIso } from "@/lib/utils";
import { addDaysIso } from "@/lib/utils/iso-date";
import { followTerm, QUICK_TERMS, quickTerm, termLabel, type TermKind } from "@/lib/utils/document-term";
import { compareText, matchesPhone, matchesSearch } from "@/lib/utils/text";
import { describeActionError, fieldErrorsOf } from "@/lib/utils/action-error";
import { createClient } from "@/app/actions/client.actions";
import { useStore } from "@/lib/store";
import { toast } from "sonner";

interface DocumentCommercialHeaderProps {
  type: TermKind;
  client: Client | null;
  onSelectClient: (c: Client) => void;
  clients: Client[];
  docDate: string;
  onDocDateChange: (d: string) => void;
  /** Échéance d'une facture ou fin de validité d'un devis ; vide si elle n'a pas été choisie. */
  secondaryDate: string;
  onSecondaryDateChange: (d: string) => void;
  /** Échéance qui s'applique quand aucune n'est choisie (conditions de règlement de l'entreprise). */
  defaultSecondaryDate?: string;
  disabled?: boolean;
  /** Messages affichés sous la barre après un enregistrement refusé. */
  clientError?: string | null;
  dateError?: string | null;
  secondaryDateError?: string | null;
}

const matchesClient = (c: Client, query: string) => matchesSearch(query, c.name, c.email, c.phone, c.nif) || matchesPhone(query, c.phone);

/** Tête du document : à qui, et quand. Chacun s'ouvre dans sa bulle, sans quitter la saisie (ADR-0109). */
export function DocumentCommercialHeader({
  type,
  client,
  onSelectClient,
  clients,
  disabled = false,
  clientError,
  ...dates
}: DocumentCommercialHeaderProps) {
  const [isClientFormOpen, setIsClientFormOpen] = React.useState(false);
  const [isCreatingClient, setIsCreatingClient] = React.useState(false);
  const [clientFormData, setClientFormData] = React.useState<ClientFormData>(EMPTY_CLIENT_FORM);
  const addClient = useStore((state) => state.addClient);

  const handleCreateClient = async () => {
    if (isCreatingClient) return;
    const failure = "Le client n'a pas pu être ajouté.";
    setIsCreatingClient(true);
    try {
      const res = await createClient(toClientPayload(clientFormData));
      if (res.success && res.data) {
        addClient(res.data);
        setIsClientFormOpen(false);
        setClientFormData(EMPTY_CLIENT_FORM);
        if (isInactiveClient(res.data)) {
          toast.warning("Client ajouté, mais inactif\u00a0: il ne peut pas être facturé.");
        } else {
          onSelectClient(res.data);
          toast.success("Client ajouté et sélectionné.");
        }
      } else {
        toast.error(describeActionError(res, failure));
        return fieldErrorsOf(res);
      }
    } catch {
      toast.error(failure);
    } finally {
      setIsCreatingClient(false);
    }
  };

  const choices = React.useMemo(() => clients.filter((c) => !c.deletedAt).sort((a, b) => compareText(a.name, b.name)), [clients]);

  const openClientForm = (query: string) => {
    // La recherche sans résultat devient le nom proposé.
    setClientFormData({ ...EMPTY_CLIENT_FORM, name: choices.some((c) => matchesClient(c, query)) ? "" : query });
    setIsClientFormOpen(true);
  };

  const problems = [
    { id: "document-client-error", message: clientError },
    { id: "document-dates-error", message: dates.dateError },
    { id: "document-term-error", message: dates.secondaryDateError },
  ].filter((problem) => problem.message);

  return (
    <div className="shrink-0 border-b border-border px-[22px] py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <SearchPicker
          label="Rechercher un client"
          items={choices}
          keyOf={(c) => c.id}
          matches={matchesClient}
          isDisabled={isInactiveClient}
          onSelect={onSelectClient}
          empty={(query) => (query ? `Aucun client trouvé pour «\u00a0${query}\u00a0».` : "Aucun client enregistré.")}
          className="w-[400px]"
          renderItem={(c) => (
            <>
              <ClientAvatar client={c} className="size-9 rounded-[10px]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{c.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {isInactiveClient(c) ? "Inactif\u00a0: à réactiver dans la page Clients" : contactOf(c)}
                </span>
              </span>
            </>
          )}
          footer={(close, query) => (
            <PopoverChoice
              icon={Plus}
              title="Nouveau client"
              hint="Il s'ajoute à vos clients et à ce document"
              onClick={() => {
                close();
                openClientForm(query);
              }}
            />
          )}
          trigger={
            <button
              type="button"
              id="document-client"
              disabled={disabled}
              aria-invalid={clientError ? true : undefined}
              aria-describedby={clientError ? "document-client-error" : undefined}
              className={cn(
                "group flex min-h-[52px] min-w-0 flex-[1_1_250px] items-center gap-3.5 rounded-xl text-left transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring enabled:cursor-pointer",
                !client && "border border-dashed border-input px-3 py-1.5 enabled:hover:border-primary enabled:hover:bg-surface-hover aria-invalid:border-destructive"
              )}
            >
              {client ? <ClientAvatar client={client} className="size-11" /> : <IconBubble icon={UserRoundPlus} className="size-10" />}
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="truncate text-base font-bold tracking-[-0.01em]">{client ? client.name : "Sélectionner un client"}</span>
                  {client && isInactiveClient(client) && <StatusPill tone="neutre">Inactif</StatusPill>}
                </span>
                <span className="flex min-w-0 gap-2.5 text-sm">
                  {client && !disabled && <span className="shrink-0 font-semibold text-primary underline-offset-4 group-hover:underline">Changer de client</span>}
                  <span className="min-w-0 truncate text-muted-foreground">{client ? contactOf(client) : "Rechercher dans vos clients"}</span>
                </span>
              </span>
            </button>
          }
        />
        <DocumentDates type={type} disabled={disabled} {...dates} />
      </div>
      {problems.map(({ id, message }) => (
        <p key={id} id={id} role="alert" className="pt-2 text-sm font-medium text-destructive">
          {message}
        </p>
      ))}
      <ClientFormDialog
        mode="add"
        isOpen={isClientFormOpen}
        onOpenChange={setIsClientFormOpen}
        data={clientFormData}
        onChange={setClientFormData}
        onSubmit={handleCreateClient}
        isSubmitting={isCreatingClient}
      />
    </div>
  );
}

const contactOf = (client: Client) => client.email || client.phone || "Aucune coordonnée";

const TERM_TEXTS = {
  facture: { issued: "Émise", title: "Dates de la facture", group: "Échéance", field: "Date d'échéance", empty: "JJ/MM/AAAA" },
  devis: { issued: "Établi", title: "Dates du devis", group: "Validité", field: "Valable jusqu'au", empty: "Sans date limite" },
} as const;

/** Date du document et délai : deux réglages liés, dans la même bulle. */
function DocumentDates({
  type,
  docDate,
  onDocDateChange,
  secondaryDate,
  onSecondaryDateChange,
  defaultSecondaryDate = "",
  dateError,
  secondaryDateError,
  disabled,
}: Pick<
  DocumentCommercialHeaderProps,
  "type" | "docDate" | "onDocDateChange" | "secondaryDate" | "onSecondaryDateChange" | "defaultSecondaryDate" | "dateError" | "secondaryDateError" | "disabled"
>) {
  const texts = TERM_TEXTS[type];
  const end = secondaryDate || defaultSecondaryDate;
  const chosenTerm = quickTerm(type, docDate, end);
  const hint = secondaryDate
    ? defaultSecondaryDate && defaultSecondaryDate !== secondaryDate && `Vos conditions donnent le ${formatDate(defaultSecondaryDate)}.`
    : defaultSecondaryDate
      ? "D'après vos conditions de règlement."
      : "Sans date, le devis n'expire pas.";
  const errorIds = [dateError && "document-dates-error", secondaryDateError && "document-term-error"].filter(Boolean).join(" ");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          aria-invalid={errorIds ? true : undefined}
          aria-describedby={errorIds || undefined}
          className="h-auto min-h-[48px] gap-3 py-1.5"
        >
          <CalendarDays className="text-muted-foreground" />
          <span className="text-left leading-[1.3]">
            <span className="block text-xs font-medium text-muted-foreground">
              {docDate === getLocalTodayIso() ? `${texts.issued} aujourd'hui` : docDate ? `${texts.issued} le ${formatDate(docDate)}` : "Date à indiquer"}
            </span>
            <span className="block">{termLabel(type, docDate, end)}</span>
          </span>
          <ChevronDown className="size-4 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[352px] space-y-4">
        <PopoverHeading title={texts.title} className="pb-0" />
        <FieldRow id="document-date" label="Date d'émission" required error={dateError}>
          {(aria) => (
            <DatePicker
              {...aria}
              value={docDate}
              onChange={(next) => {
                onDocDateChange(next);
                onSecondaryDateChange(followTerm(type, docDate, secondaryDate, next));
              }}
            />
          )}
        </FieldRow>
        <div className="space-y-2">
          <p aria-hidden="true" className="text-sm font-semibold">{texts.group}</p>
          <QuickChoices
            label={texts.group}
            options={QUICK_TERMS[type].map((days) => ({ value: days, label: days === 0 ? "Comptant" : `${days} jours` }))}
            value={chosenTerm}
            onChange={(days) => onSecondaryDateChange(addDaysIso(docDate, days))}
          />
        </div>
        <FieldRow id="document-secondary-date" label={texts.field} error={secondaryDateError} hint={hint || undefined}>
          {(aria) => (
            <DatePicker
              {...aria}
              value={end}
              onChange={onSecondaryDateChange}
              clearable={Boolean(secondaryDate)}
              placeholder={texts.empty}
            />
          )}
        </FieldRow>
      </PopoverContent>
    </Popover>
  );
}
