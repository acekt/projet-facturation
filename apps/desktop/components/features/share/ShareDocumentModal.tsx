"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, Copy, Download, FileText, FolderOpen, Loader2, Mail, MessageCircle, Send, Settings2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { Button } from "@workspace/ui/components/button";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { Input } from "@workspace/ui/components/input";
import { Tabs, TabsList, TabsTrigger } from "@workspace/ui/components/tabs";
import { Textarea } from "@workspace/ui/components/textarea";
import { updateClient } from "@/app/actions/client.actions";
import { clearSmtpPasswordAction, updateSettings } from "@/app/actions/settings.actions";
import { logDocumentShareAction, sendDocumentEmailInAppAction, testSmtpConnectionAction } from "@/app/actions/share.actions";
import { DocumentA4 } from "@/components/document-a4";
import type { DocumentType } from "@/components/features/document-a4/A4Header";
import { FieldRow } from "@/components/features/common/FieldRow";
import { PasswordInput } from "@/components/features/common/PasswordInput";
import { exportElementToPdfBase64, exportElementToPdfDialog } from "@/lib/electron-print";
import { Permissions } from "@/lib/permissions";
import { ShareService, type ShareContext, type ShareDocumentType } from "@/lib/services/ShareService";
import { useStore, type Client, type CreditNote, type Invoice, type Quote } from "@/lib/store";
import type { CreditNoteResponse, InvoiceResponse, QuoteResponse } from "@/lib/types/api";
import { describeActionError } from "@/lib/utils/action-error";
import { isValidEmail } from "@/lib/utils/contact";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { buildDocumentPdfFilename } from "@/lib/utils/document-pdf";

type SharedDocument = Quote | Invoice | CreditNote;
type ShareKind = "quote" | "credit_note" | "invoice";

interface ShareDocumentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  document: SharedDocument;
  type: ShareDocumentType;
}

function shareKind(type: ShareDocumentType): ShareKind {
  if (type === "quote" || type === "devis") return "quote";
  if (type === "credit_note" || type === "avoir") return "credit_note";
  return "invoice";
}

const A4_TYPE: Record<ShareKind, DocumentType> = { quote: "devis", credit_note: "avoir", invoice: "facture" };
const DOCUMENT_LABEL: Record<ShareKind, string> = { quote: "ce devis", credit_note: "cet avoir", invoice: "cette facture" };

const errorText = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

export function ShareDocumentModal({ open, onOpenChange, document: docData, type }: ShareDocumentModalProps) {
  const kind = shareKind(type);
  const a4ContainerId = `share-modal-a4-${String(docData?.id || docData?.number || "doc").replace(/[^a-zA-Z0-9_-]/g, "_")}`;

  return (
    <>
      {/* Rendu A4 autonome hors écran : le PDF envoyé est celui de l'aperçu, quelle que soit la page ouverte. */}
      {open && docData && (
        <div
          style={{ position: "fixed", left: "-9999px", top: 0, width: "210mm", pointerEvents: "none", zIndex: -1 }}
          aria-hidden="true"
        >
          <div id={a4ContainerId}>
            <DocumentA4 data={docData as unknown as InvoiceResponse | QuoteResponse | CreditNoteResponse} type={A4_TYPE[kind]} />
          </div>
        </div>
      )}

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[600px] max-h-[88vh] flex flex-col overflow-hidden p-0 gap-0">
          {/* Démonté à la fermeture. Le message n'est préparé qu'à l'ouverture : l'enregistrement du contact ou de la
              configuration e-mail relançait cette préparation et effaçait le texte déjà modifié. */}
          {docData && (
            <ShareForm
              key={docData.id}
              docData={docData}
              kind={kind}
              a4ContainerId={a4ContainerId}
              onClose={() => onOpenChange(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ShareForm({
  docData,
  kind,
  a4ContainerId,
  onClose,
}: {
  docData: SharedDocument;
  kind: ShareKind;
  a4ContainerId: string;
  onClose: () => void;
}) {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const clients = useStore((s) => s.clients);
  const creditNotes = useStore((s) => s.creditNotes);
  const updateClientInStore = useStore((s) => s.updateClient);
  // Lot L8 (ADR-0101) : la configuration SMTP est réservée à l'administrateur, comme côté serveur.
  const canConfigureSmtp = Permissions.configureSmtp(useStore((s) => s.user?.role));

  // Par identifiant seulement : avec le nom ou l'adresse, les coordonnées d'un homonyme étaient modifiées.
  const client = React.useMemo<Client | undefined>(() => clients?.find((c) => c.id === docData.clientId), [clients, docData.clientId]);
  const companyName = settings?.companyName || "Notre entreprise";
  const pdfFilename = buildDocumentPdfFilename(A4_TYPE[kind], docData.number);

  const [initial] = React.useState(() => {
    const context: ShareContext = { creditNotes, rates: settings };
    return {
      phone: (client?.phone || "").trim(),
      email: (client?.email || (docData as Invoice | Quote).clientEmail || "").trim(),
      subject: ShareService.generateEmailSubject(docData, kind, companyName),
      whatsapp: ShareService.generateDocumentMessage(docData, kind, companyName, "whatsapp", context),
      emailBody: ShareService.generateDocumentMessage(docData, kind, companyName, "email", context),
    };
  });

  const [channel, setChannel] = React.useState<"whatsapp" | "email">("whatsapp");
  const [phone, setPhone] = React.useState(initial.phone);
  const [email, setEmail] = React.useState(initial.email);
  const [emailSubject, setEmailSubject] = React.useState(initial.subject);
  const [whatsappMessage, setWhatsappMessage] = React.useState(initial.whatsapp);
  const [emailMessage, setEmailMessage] = React.useState(initial.emailBody);
  const [attachPdf, setAttachPdf] = React.useState(true);
  // `null` : choix par défaut (enregistrer un premier numéro, ne pas remplacer celui qui existe).
  const [savePhone, setSavePhone] = React.useState<boolean | null>(null);
  const [isSending, setIsSending] = React.useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = React.useState(false);
  const [phoneError, setPhoneError] = React.useState<string | null>(null);
  const [emailError, setEmailError] = React.useState<string | null>(null);
  const [confirmation, setConfirmation] = React.useState<{ title: string; text: string } | null>(null);
  const [showSmtpForm, setShowSmtpForm] = React.useState(false);

  // SEC-06 (ADR-0098) : le mot de passe SMTP n'est jamais renvoyé ; seul l'indicateur « configuré » l'est.
  const isSmtpPassConfigured = Boolean(settings?.smtpPassConfigured);
  const isSmtpConfigured = Boolean(settings?.smtpHost?.trim() && settings?.smtpUser?.trim() && isSmtpPassConfigured);

  const normalizedPhone = ShareService.isValidWhatsAppPhone(phone) ? ShareService.normalizePhoneForWhatsApp(phone) : "";
  const savedPhone = (client?.phone || "").trim();
  const savedEmail = (client?.email || "").trim();
  const isNewPhone = Boolean(client && normalizedPhone && normalizedPhone !== ShareService.normalizePhoneForWhatsApp(savedPhone));
  const isNewEmail = Boolean(client && isValidEmail(email) && email.trim().toLowerCase() !== savedEmail.toLowerCase());
  const willSavePhone = isNewPhone && (savePhone ?? !savedPhone);

  /** Enregistre la coordonnée sur la fiche du client. Lève une erreur si le serveur la refuse. */
  const saveContact = async (change: { phone?: string; email?: string }) => {
    if (!client) return;
    const response = await updateClient(client.id, {
      name: client.name,
      email: change.email ?? (savedEmail || null),
      phone: change.phone ?? (savedPhone || undefined),
      address: client.address || undefined,
      nif: client.nif || null,
      rccm: client.rccm || null,
      status: client.status,
    });
    if (!response.success) throw new Error(describeActionError(response, "La fiche du client n'a pas pu être mise à jour."));
    updateClientInStore(client.id, change);
  };

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(channel === "whatsapp" ? whatsappMessage : emailMessage);
      toast.success("Message copié");
    } catch {
      toast.error("Le message n'a pas pu être copié.");
    }
  };

  const handleDownloadPdf = async () => {
    setIsDownloadingPdf(true);
    try {
      const res = await exportElementToPdfDialog(a4ContainerId, pdfFilename);
      if (res.saved) toast.success("PDF enregistré", { description: res.filePath || pdfFilename });
    } catch (error) {
      toast.error("Le PDF n'a pas pu être généré.", { description: errorText(error, "Erreur inconnue") });
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  /** Sans envoi direct : le PDF est enregistré et le texte copié, à coller dans sa propre messagerie. */
  const handlePrepareEmailManually = async () => {
    setIsSending(true);
    try {
      const textToCopy = `Objet : ${emailSubject}\nDestinataire : ${email}\n\n${emailMessage}`;
      if (window.electron?.saveAndRevealPdf) {
        const { pdfBase64 } = await exportElementToPdfBase64(a4ContainerId, pdfFilename);
        const revealed = await window.electron.saveAndRevealPdf({ pdfBase64, pdfFilename, textToCopy });
        toast.success("PDF enregistré et message copié", { description: revealed.filePath || undefined });
      } else {
        await navigator.clipboard?.writeText(textToCopy);
        await exportElementToPdfDialog(a4ContainerId, pdfFilename);
        toast.success("PDF enregistré et message copié");
      }
    } catch (error) {
      toast.error("Le PDF n'a pas pu être préparé.", { description: errorText(error, "Erreur inconnue") });
    } finally {
      setIsSending(false);
    }
  };

  const sendByWhatsApp = async () => {
    // La confirmation affichée est celle de l'essai précédent : elle restait verte au-dessus d'un numéro refusé.
    setConfirmation(null);
    if (!normalizedPhone) {
      setPhoneError("Saisissez un numéro WhatsApp valide, par exemple 077 12 34 56.");
      return;
    }
    setIsSending(true);
    try {
      if (willSavePhone) await saveContact({ phone: phone.trim() });

      if (window.electron?.openWhatsAppInApp) {
        const pdfBase64 = attachPdf ? (await exportElementToPdfBase64(a4ContainerId, pdfFilename)).pdfBase64 : undefined;
        const result = await window.electron.openWhatsAppInApp({
          phone: normalizedPhone,
          message: whatsappMessage,
          pdfBase64,
          pdfFilename,
        });
        setConfirmation({
          title: "WhatsApp est ouvert",
          text: result?.filePath
            ? `Le message est prêt pour ${normalizedPhone}. Glissez le fichier ${pdfFilename}, affiché dans son dossier, dans la conversation, puis envoyez.`
            : `Le message est prêt pour ${normalizedPhone}. Il reste à l'envoyer depuis WhatsApp.`,
        });
      } else {
        const url = ShareService.generateWhatsAppLink(normalizedPhone, whatsappMessage);
        if (window.electron?.openExternal) await window.electron.openExternal(url);
        else window.open(url, "_blank");
        setConfirmation({ title: "WhatsApp est ouvert", text: `Le message est prêt pour ${normalizedPhone}. Il reste à l'envoyer depuis WhatsApp.` });
      }
      // Journalisé une fois WhatsApp ouvert : un échec était inscrit comme un partage réussi.
      await logDocumentShareAction("WhatsApp", docData.number, normalizedPhone);
    } catch (error) {
      toast.error("WhatsApp n'a pas pu être ouvert.", { description: errorText(error, "Erreur inconnue") });
    } finally {
      setIsSending(false);
    }
  };

  const sendByEmail = async () => {
    const recipient = email.trim();
    if (!isValidEmail(recipient)) {
      setEmailError("Saisissez une adresse e-mail valide.");
      return;
    }
    setIsSending(true);
    try {
      // Le serveur n'accepte que l'adresse de la fiche du client (M4) : on l'y enregistre d'abord.
      if (isNewEmail) await saveContact({ email: recipient });
      const { pdfBase64 } = await exportElementToPdfBase64(a4ContainerId, pdfFilename);
      const response = await sendDocumentEmailInAppAction({
        to: recipient,
        subject: emailSubject.trim() || initial.subject,
        textBody: emailMessage,
        htmlBody: ShareService.generateDocumentEmailHtml(docData, kind, companyName, emailMessage, { creditNotes, rates: settings }),
        pdfBase64,
        pdfFilename,
        documentNumber: docData.number,
        documentType: kind,
      });

      if (!response.success) {
        // Le serveur renvoie le code au premier niveau de la réponse (`code`), pas dans `details`.
        if (response.code === "SMTP_NOT_CONFIGURED") {
          setShowSmtpForm(canConfigureSmtp);
          toast.info("L'envoi direct n'est pas configuré", {
            description: canConfigureSmtp
              ? "Renseignez le serveur d'envoi ci-dessous, ou enregistrez le PDF et copiez le message."
              : "Demandez à un administrateur de configurer l'envoi d'e-mails, ou enregistrez le PDF et copiez le message.",
          });
          return;
        }
        throw new Error(describeActionError(response, "L'e-mail n'a pas pu être envoyé."));
      }
      setConfirmation({ title: "E-mail envoyé", text: `Envoyé à ${recipient} avec la pièce jointe ${pdfFilename}.` });
    } catch (error) {
      toast.error("Échec de l'envoi de l'e-mail", { description: errorText(error, "Erreur inconnue") });
    } finally {
      setIsSending(false);
    }
  };

  // Un e-mail parti est parti : le bouton disparaît, pour ne pas l'envoyer deux fois.
  const isEmailDone = channel === "email" && confirmation !== null;

  return (
    <>
      <DialogHeader className="shrink-0 px-6 pt-5 pb-4 border-b border-border bg-muted/20 space-y-3">
        <div className="pr-6">
          <DialogTitle>Envoyer le document</DialogTitle>
          <DialogDescription className="mt-1">
            Envoyez {DOCUMENT_LABEL[kind]} N° <span className="font-semibold text-foreground">{displayDocumentNumber(docData.number)}</span> à{" "}
            {docData.clientName}.
          </DialogDescription>
        </div>
        <Tabs
          value={channel}
          onValueChange={(value) => {
            setChannel(value as "whatsapp" | "email");
            setConfirmation(null);
          }}
          className="w-full"
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="whatsapp" className="gap-2 cursor-pointer">
              <MessageCircle className="size-4" aria-hidden="true" />
              WhatsApp
            </TabsTrigger>
            <TabsTrigger value="email" className="gap-2 cursor-pointer">
              <Mail className="size-4" aria-hidden="true" />
              E-mail
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </DialogHeader>

      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
        {confirmation && (
          <div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 flex items-start gap-3 text-sm text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 min-w-0">
              <p className="font-semibold">{confirmation.title}</p>
              <p className="leading-relaxed break-words">{confirmation.text}</p>
            </div>
          </div>
        )}

        {channel === "whatsapp" ? (
          <div className="space-y-3">
            <FieldRow
              id="share-whatsapp-phone"
              label="Numéro WhatsApp"
              required
              error={phoneError}
              hint={normalizedPhone ? `Message envoyé au ${normalizedPhone}` : "Hors du Gabon, commencez par l'indicatif du pays, par exemple +33."}
            >
              {(aria) => (
                <Input
                  {...aria}
                  type="tel"
                  autoComplete="off"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setPhoneError(null);
                  }}
                  placeholder="077 12 34 56"
                />
              )}
            </FieldRow>
            {isNewPhone && (
              <label className="flex items-start gap-2 text-sm text-muted-foreground cursor-pointer">
                <Checkbox className="mt-0.5" checked={willSavePhone} onCheckedChange={(checked) => setSavePhone(checked === true)} />
                <span>
                  {savedPhone ? `Remplacer ${savedPhone} par ce numéro sur la fiche du client` : "Enregistrer ce numéro sur la fiche du client"}
                </span>
              </label>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {(!isSmtpConfigured || showSmtpForm) && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-3">
                <div className="flex items-start gap-2.5 text-sm">
                  <AlertCircle className="size-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="font-semibold text-amber-800 dark:text-amber-300">L&apos;envoi direct n&apos;est pas configuré</p>
                    <p className="text-muted-foreground">
                      {canConfigureSmtp
                        ? "Renseignez votre serveur d'envoi, ou enregistrez le PDF et copiez le message dans votre messagerie."
                        : "Un administrateur peut le configurer. En attendant, enregistrez le PDF et copiez le message dans votre messagerie."}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canConfigureSmtp && (
                    <Button type="button" size="sm" variant="outline" aria-expanded={showSmtpForm} onClick={() => setShowSmtpForm((v) => !v)} className="gap-1.5 bg-background">
                      <Settings2 className="size-3.5" aria-hidden="true" />
                      {showSmtpForm ? "Masquer la configuration" : "Configurer l'envoi"}
                    </Button>
                  )}
                  <Button type="button" size="sm" variant="outline" onClick={handlePrepareEmailManually} disabled={isSending} className="gap-1.5 bg-background">
                    <FolderOpen className="size-3.5" aria-hidden="true" />
                    Enregistrer le PDF et copier le message
                  </Button>
                </div>
                {canConfigureSmtp && showSmtpForm && (
                  <SmtpQuickForm
                    isPassConfigured={isSmtpPassConfigured}
                    settings={settings}
                    onSaved={(next) => setSettings({ ...settings, ...next })}
                    onDone={() => setShowSmtpForm(false)}
                  />
                )}
              </div>
            )}

            <FieldRow
              id="share-email-recipient"
              label="Adresse e-mail du destinataire"
              required
              error={emailError}
              hint={
                isNewEmail
                  ? savedEmail
                    ? `Cette adresse remplacera ${savedEmail} sur la fiche du client.`
                    : "Cette adresse sera enregistrée sur la fiche du client."
                  : undefined
              }
            >
              {(aria) => (
                <Input
                  {...aria}
                  type="email"
                  autoComplete="off"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setEmailError(null);
                  }}
                  placeholder="client@exemple.com"
                />
              )}
            </FieldRow>
            <FieldRow id="share-email-subject" label="Objet">
              {(aria) => <Input {...aria} value={emailSubject} onChange={(e) => setEmailSubject(e.target.value)} placeholder={initial.subject} />}
            </FieldRow>
          </div>
        )}

        <FieldRow id="share-message-body" label="Message">
          {(aria) => (
            <Textarea
              {...aria}
              rows={8}
              value={channel === "whatsapp" ? whatsappMessage : emailMessage}
              onChange={(e) => (channel === "whatsapp" ? setWhatsappMessage(e.target.value) : setEmailMessage(e.target.value))}
              className="min-h-[150px] leading-relaxed resize-y"
            />
          )}
        </FieldRow>

        <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <FileText className="size-4 text-primary shrink-0" aria-hidden="true" />
              <p className="text-sm font-medium text-foreground truncate" title={pdfFilename}>
                {pdfFilename}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button type="button" variant="outline" size="sm" onClick={handleDownloadPdf} disabled={isDownloadingPdf} className="gap-1.5">
                <Download className="size-3.5" aria-hidden="true" />
                {isDownloadingPdf ? "Génération…" : "Télécharger PDF"}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={handleCopyMessage} className="gap-1.5">
                <Copy className="size-3.5" aria-hidden="true" />
                Copier le message
              </Button>
            </div>
          </div>
          {channel === "whatsapp" ? (
            <label className="flex items-start gap-2 text-sm text-muted-foreground cursor-pointer">
              <Checkbox className="mt-0.5" checked={attachPdf} onCheckedChange={(checked) => setAttachPdf(checked === true)} />
              <span>Préparer le PDF à glisser dans la conversation</span>
            </label>
          ) : (
            <p className="text-sm text-muted-foreground">Ce PDF est joint à l&apos;e-mail.</p>
          )}
        </div>
      </div>

      <DialogFooter className="shrink-0 px-6 py-3.5 border-t border-border bg-muted/30">
        <Button type="button" variant="outline" onClick={onClose} disabled={isSending}>
          {confirmation ? "Fermer" : "Annuler"}
        </Button>
        {!isEmailDone && (
          <Button
            type="button"
            onClick={channel === "whatsapp" ? sendByWhatsApp : sendByEmail}
            disabled={isSending || (channel === "whatsapp" ? !phone.trim() : !email.trim())}
            className="gap-2"
          >
            {isSending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
            {channel === "whatsapp" ? "Ouvrir WhatsApp" : "Envoyer maintenant"}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}

type StoreSettings = ReturnType<typeof useStore.getState>["settings"];

/** Configuration rapide du serveur d'envoi, testée avant d'être enregistrée. */
function SmtpQuickForm({
  settings,
  isPassConfigured,
  onSaved,
  onDone,
}: {
  settings: StoreSettings;
  isPassConfigured: boolean;
  onSaved: (next: Partial<StoreSettings>) => void;
  onDone: () => void;
}) {
  const [host, setHost] = React.useState(settings?.smtpHost || "");
  const [port, setPort] = React.useState(String(settings?.smtpPort || 587));
  const [user, setUser] = React.useState(settings?.smtpUser || "");
  const [pass, setPass] = React.useState("");
  const [secure, setSecure] = React.useState(Boolean(settings?.smtpSecure));
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const handleClearPass = async () => {
    setIsSaving(true);
    try {
      const response = await clearSmtpPasswordAction();
      if (!response.success || !response.data) throw new Error(describeActionError(response, "Le mot de passe n'a pas pu être supprimé."));
      onSaved(response.data as Partial<StoreSettings>);
      setPass("");
      toast.success("Mot de passe supprimé");
    } catch (err) {
      setError(errorText(err, "Le mot de passe n'a pas pu être supprimé."));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = async () => {
    const portNumber = Number(port);
    // Mot de passe vide accepté s'il en existe déjà un : le serveur utilise alors celui qui est enregistré.
    if (!host.trim() || !user.trim() || (!pass && !isPassConfigured)) {
      setError("Renseignez l'hôte, l'identifiant et le mot de passe.");
      return;
    }
    if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
      setError("Le port est un nombre entre 1 et 65535 (587 ou 465 en général).");
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const smtp = { smtpHost: host.trim(), smtpPort: portNumber, smtpUser: user.trim(), smtpPass: pass, smtpSecure: secure };
      const tested = await testSmtpConnectionAction(smtp);
      if (!tested.success) throw new Error(describeActionError(tested, "Le serveur d'envoi n'a pas répondu."));
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id, ...current } = (settings || {}) as StoreSettings & { id?: number };
      const saved = await updateSettings({ ...current, ...smtp });
      if (!saved.success || !saved.data) throw new Error(describeActionError(saved, "La configuration n'a pas pu être enregistrée."));
      onSaved(saved.data as Partial<StoreSettings>);
      toast.success("Envoi d'e-mails configuré");
      onDone();
    } catch (err) {
      setError(errorText(err, "La configuration n'a pas pu être enregistrée."));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-background p-3 rounded-lg border border-border">
      <FieldRow id="share-smtp-host" label="Hôte SMTP">
        {(aria) => <Input {...aria} value={host} onChange={(e) => setHost(e.target.value)} placeholder="smtp.exemple.com" />}
      </FieldRow>
      <FieldRow id="share-smtp-port" label="Port">
        {(aria) => <Input {...aria} inputMode="numeric" value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, "").slice(0, 5))} />}
      </FieldRow>
      <FieldRow id="share-smtp-user" label="Identifiant">
        {(aria) => <Input {...aria} autoComplete="off" value={user} onChange={(e) => setUser(e.target.value)} placeholder="envoi@exemple.com" />}
      </FieldRow>
      <FieldRow id="share-smtp-pass" label="Mot de passe" hint={isPassConfigured ? "Laissez vide pour garder celui qui est enregistré." : undefined}>
        {(aria) => <PasswordInput {...aria} autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} />}
      </FieldRow>
      <label className="sm:col-span-2 flex items-center gap-2 text-sm cursor-pointer">
        <Checkbox checked={secure} onCheckedChange={(checked) => setSecure(checked === true)} />
        <span>Connexion SSL/TLS directe (port 465)</span>
      </label>
      {error && (
        <p role="alert" className="sm:col-span-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="sm:col-span-2 flex flex-wrap items-center justify-end gap-2">
        {isPassConfigured && (
          <Button type="button" size="sm" variant="ghost" onClick={handleClearPass} disabled={isSaving}>
            Supprimer le mot de passe enregistré
          </Button>
        )}
        <Button type="button" size="sm" onClick={handleSave} disabled={isSaving} className="gap-1.5">
          {isSaving && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
          Tester et enregistrer
        </Button>
      </div>
    </div>
  );
}
