"use client";

import * as React from "react";
import { CircleCheck, Copy, Download, FileDown, Loader2, Mail, MessageCircle, Send, Settings2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent } from "@workspace/ui/components/dialog";
import { Button } from "@workspace/ui/components/button";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { InitialsAvatar } from "@workspace/ui/components/icon-tile";
import { Input } from "@workspace/ui/components/input";
import { Switch } from "@workspace/ui/components/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@workspace/ui/components/tabs";
import { Textarea } from "@workspace/ui/components/textarea";
import { updateClient } from "@/app/actions/client.actions";
import { logDocumentShareAction, sendDocumentEmailInAppAction } from "@/app/actions/share.actions";
import { DocumentA4 } from "@/components/document-a4";
import type { DocumentType } from "@/components/features/document-a4/A4Header";
import { DialogHead, dialogFootClassName } from "@/components/features/common/DetailsDialog";
import { DocumentSheet } from "@/components/features/common/DocumentPreview";
import { FieldRow } from "@/components/features/common/FieldRow";
import { SmtpQuickForm } from "@/components/features/share/SmtpQuickForm";
import { exportElementToPdfBase64, exportElementToPdfDialog } from "@/lib/electron-print";
import { Permissions } from "@/lib/permissions";
import { ShareService, type ShareContext, type ShareDocumentType } from "@/lib/services/ShareService";
import { useStore, type Client, type CreditNote, type Invoice, type Quote } from "@/lib/store";
import type { CreditNoteResponse, InvoiceResponse, QuoteResponse } from "@/lib/types/api";
import { formatCurrency } from "@/lib/utils";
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
const WINDOW_TITLE: Record<ShareKind, string> = { quote: "Envoyer le devis", credit_note: "Envoyer l'avoir", invoice: "Envoyer la facture" };

const errorText = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

export function ShareDocumentModal({ open, onOpenChange, document: docData, type }: ShareDocumentModalProps) {
  const kind = shareKind(type);
  const a4Data = docData as unknown as InvoiceResponse | QuoteResponse | CreditNoteResponse;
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
            <DocumentA4 data={a4Data} type={A4_TYPE[kind]} />
          </div>
        </div>
      )}

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[92vh] gap-0 overflow-hidden p-0 sm:max-w-[560px] min-[66.25rem]:max-w-[1010px]">
          {docData && (
            <div className="hidden w-[470px] shrink-0 items-center justify-center overflow-hidden bg-[radial-gradient(90%_60%_at_50%_0%,#2f66ff_0%,#1546d6_46%,#0b2a8c_100%)] [--feuille:.455] min-[66.25rem]:flex">
              <DocumentSheet data={a4Data} type={A4_TYPE[kind]} className="-rotate-2" />
            </div>
          )}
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

  // SEC-06 (ADR-0098) : le mot de passe SMTP n'est jamais renvoyé ; seul l'indicateur « configuré » l'est.
  const isSmtpPassConfigured = Boolean(settings?.smtpPassConfigured);
  const isSmtpConfigured = Boolean(settings?.smtpHost?.trim() && settings?.smtpUser?.trim() && isSmtpPassConfigured);

  // La fenêtre s'ouvre sur l'envoi qui peut partir tout de suite ; WhatsApp ne demande aucune configuration.
  const [channel, setChannel] = React.useState<"whatsapp" | "email">(isSmtpConfigured && isValidEmail(initial.email) ? "email" : "whatsapp");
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

  // Coordonnée connue : montrée telle quelle. Le champ ne s'ouvre qu'avec « Modifier », ou s'il manque quelque chose.
  const hasKnownPhone = ShareService.isValidWhatsAppPhone(initial.phone);
  const hasKnownEmail = isValidEmail(initial.email);
  const [isEditingPhone, setEditingPhone] = React.useState(!hasKnownPhone);
  const [isEditingEmail, setEditingEmail] = React.useState(!hasKnownEmail);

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
      const textToCopy = `Objet\u00a0: ${emailSubject}\nDestinataire\u00a0: ${email}\n\n${emailMessage}`;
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

  const isWhatsApp = channel === "whatsapp";
  const showSmtpNotice = !isWhatsApp && (!isSmtpConfigured || showSmtpForm);

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <DialogHead title={WINDOW_TITLE[kind]} description={`${displayDocumentNumber(docData.number)}, ${formatCurrency(docData.total)}`} />
      <Tabs
        value={channel}
        onValueChange={(value) => {
          setChannel(value as "whatsapp" | "email");
          setConfirmation(null);
        }}
        className="min-h-0 flex-1 gap-0"
      >
        <TabsList className="mx-6 mb-4 grid h-12 w-auto shrink-0 grid-cols-2">
          <TabsTrigger value="email">
            <Mail aria-hidden="true" />
            E-mail
          </TabsTrigger>
          <TabsTrigger value="whatsapp">
            <MessageCircle aria-hidden="true" />
            WhatsApp
          </TabsTrigger>
        </TabsList>

        <TabsContent value={channel} tabIndex={-1} className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-6 pt-1 pb-6">
          {confirmation && (
            <div role="status" className="flex items-start gap-3 rounded-xl bg-turquoise-soft px-4 py-3 text-sm text-turquoise-ink">
              <CircleCheck aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" />
              <div className="min-w-0">
                <p className="font-bold">{confirmation.title}</p>
                <p className="text-pretty break-words">{confirmation.text}</p>
              </div>
            </div>
          )}

          {showSmtpNotice && (
            <div className="rounded-xl bg-ambre-soft px-4 py-3.5 text-sm text-ambre-ink">
              <div className="flex items-start gap-3">
                <TriangleAlert aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" />
                <div className="min-w-0">
                  <p className="font-bold">L&apos;envoi direct n&apos;est pas configuré</p>
                  <p className="text-pretty">
                    {canConfigureSmtp
                      ? "Renseignez votre serveur d'envoi, ou enregistrez le PDF et copiez le message dans votre messagerie."
                      : "Un administrateur peut le configurer. En attendant, enregistrez le PDF et copiez le message dans votre messagerie."}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-3">
                {canConfigureSmtp && (
                  <Button type="button" size="sm" variant="outline" aria-expanded={showSmtpForm} onClick={() => setShowSmtpForm((v) => !v)}>
                    <Settings2 aria-hidden="true" />
                    {showSmtpForm ? "Masquer la configuration" : "Configurer l'envoi"}
                  </Button>
                )}
                <Button type="button" size="sm" variant="outline" onClick={handlePrepareEmailManually} disabled={isSending}>
                  <FileDown aria-hidden="true" />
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

          {isWhatsApp ? (
            isEditingPhone ? (
              <div className="space-y-3">
                <FieldRow
                  id="share-whatsapp-phone"
                  label="Numéro WhatsApp"
                  required
                  error={phoneError}
                  hint={normalizedPhone ? `Le message partira au ${normalizedPhone}.` : "Hors du Gabon, commencez par l'indicatif du pays, par exemple +33."}
                >
                  {(aria) => (
                    <Input
                      {...aria}
                      type="tel"
                      autoComplete="off"
                      autoFocus={hasKnownPhone}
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
                  <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                    <Checkbox className="mt-0.5" checked={willSavePhone} onCheckedChange={(checked) => setSavePhone(checked === true)} />
                    <span>
                      {savedPhone ? `Remplacer ${savedPhone} par ce numéro sur la fiche du client` : "Enregistrer ce numéro sur la fiche du client"}
                    </span>
                  </label>
                )}
              </div>
            ) : (
              <KnownRecipient name={docData.clientName} contact={phone} onEdit={() => setEditingPhone(true)} />
            )
          ) : isEditingEmail ? (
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
                  autoFocus={hasKnownEmail}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setEmailError(null);
                  }}
                  placeholder="client@exemple.com"
                />
              )}
            </FieldRow>
          ) : (
            <KnownRecipient name={docData.clientName} contact={email} onEdit={() => setEditingEmail(true)} />
          )}

          <div>
            <div className="flex min-h-9 items-center justify-between gap-3 pb-1">
              <label htmlFor="share-message-body" className="text-sm font-semibold">Message</label>
              <Button type="button" variant="ghost" size="sm" className="-mr-3 text-primary" onClick={handleCopyMessage}>
                <Copy aria-hidden="true" />
                Copier le message
              </Button>
            </div>
            {isWhatsApp ? (
              <Textarea
                id="share-message-body"
                value={whatsappMessage}
                onChange={(e) => setWhatsappMessage(e.target.value)}
                className="max-h-[260px] min-h-[150px] leading-relaxed"
              />
            ) : (
              // Objet et texte dans le même cadre, comme dans une messagerie.
              <div className="overflow-hidden rounded-lg border border-input bg-card transition-[border-color,box-shadow] duration-150 focus-within:border-ring focus-within:ring-4 focus-within:ring-ring/16 hover:border-slate-400">
                <label className="flex cursor-text items-center gap-2.5 border-b border-border px-3.5 text-sm">
                  <span className="text-muted-foreground">Objet</span>
                  <input
                    id="share-email-subject"
                    type="text"
                    autoComplete="off"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    placeholder={initial.subject}
                    className="h-11 min-w-0 flex-1 bg-transparent font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground"
                  />
                </label>
                <Textarea
                  id="share-message-body"
                  value={emailMessage}
                  onChange={(e) => setEmailMessage(e.target.value)}
                  className="max-h-[240px] min-h-[150px] rounded-none border-0 leading-relaxed focus-visible:ring-0"
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-3.5 rounded-xl border border-border bg-surface-sunken p-2.5">
            <span aria-hidden="true" className="flex h-12 w-10 shrink-0 items-end justify-center rounded-lg bg-[linear-gradient(180deg,#f2656a,#c22b33_72%)] pb-1 text-[12px] font-bold text-white">
              PDF
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold" title={pdfFilename}>{pdfFilename}</p>
              <p id="share-pdf-hint" className="text-sm text-muted-foreground">
                {isWhatsApp ? (attachPdf ? "À glisser dans la conversation" : "Le message part seul") : "Joint à l'e-mail"}
              </p>
            </div>
            {isWhatsApp && (
              <Switch checked={attachPdf} onCheckedChange={setAttachPdf} aria-label="Préparer le PDF" aria-describedby="share-pdf-hint" />
            )}
            <Button type="button" variant="outline" size="icon-sm" title="Télécharger le PDF" onClick={handleDownloadPdf} disabled={isDownloadingPdf}>
              {isDownloadingPdf ? <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <Download aria-hidden="true" />}
              <span className="sr-only">{isDownloadingPdf ? "Génération du PDF…" : "Télécharger le PDF"}</span>
            </Button>
          </div>
        </TabsContent>
      </Tabs>

      <div className={dialogFootClassName}>
        <Button type="button" variant="outline" onClick={onClose} disabled={isSending}>
          {confirmation ? "Fermer" : "Annuler"}
        </Button>
        {!isEmailDone && (
          <Button type="button" onClick={isWhatsApp ? sendByWhatsApp : sendByEmail} disabled={isSending || (isWhatsApp ? !phone.trim() : !email.trim())}>
            {isSending ? <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <Send aria-hidden="true" />}
            {isWhatsApp ? "Ouvrir WhatsApp" : "Envoyer l'e-mail"}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Destinataire dont la coordonnée figure déjà sur la fiche du client. */
function KnownRecipient({ name, contact, onEdit }: { name: string; contact: string; onEdit: () => void }) {
  return (
    <section aria-label="Destinataire">
      <h3 aria-hidden="true" className="pb-2 text-sm font-semibold">Destinataire</h3>
      <div className="flex items-center gap-3.5 rounded-xl border border-turquoise/45 bg-turquoise-soft px-3 py-2.5">
        <InitialsAvatar name={name} className="bg-card text-foreground" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p className="truncate text-sm text-turquoise-ink">{contact}</p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onEdit}>Modifier</Button>
      </div>
    </section>
  );
}
