"use server";

import crypto from "crypto";
import db from "@/lib/db";
import { getSession } from "@/lib/api/auth";
import type { ActionResponse } from "@/lib/types/api";
import { resolveActiveTenantId } from "@/lib/api/tenant";
import { sendDocumentEmailSchema, smtpTestSchema } from "@/lib/validations";
import { sendSmtpMail, verifySmtpConnection } from "@/lib/services/SmtpMailer";
import { getServerEnv } from "@/lib/env";
import type { DbSettings } from "@/lib/types/api";
import { getErrorMessage } from "@/lib/utils/action-error";
import { Permissions } from '@/lib/permissions';

export interface SendDocumentEmailPayload {
  to: string;
  cc?: string | null;
  subject: string;
  textBody: string;
  htmlBody?: string | null;
  pdfBase64?: string | null;
  pdfFilename?: string | null;
  documentNumber: string;
  documentType?: string;
}

export interface SendDocumentEmailResult {
  messageId: string;
  sentAt: string;
  recipient: string;
}

/**
 * Enregistre une action de partage de document dans la table d'audit.
 */
export async function logDocumentShareAction(
  channel: "WhatsApp" | "Email",
  documentNumber: string,
  recipient: string
): Promise<ActionResponse<void>> {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: "Non autorisé" };
    }
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.shareDocument(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const resolvedUserName = session.name || session.username || "Administrateur";

    db.prepare(`
      INSERT INTO audit_logs (id, userId, userName, action, entityType, entityId, details, createdAt, tenant_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      session.userId,
      resolvedUserName,
      "SHARE",
      "DOCUMENT",
      documentNumber,
      `Document ${documentNumber} partagé via ${channel} à ${recipient}`,
      new Date().toISOString(),
      activeTenantId
    );

    return { success: true, data: undefined };
  } catch (error) {
    console.error("[Action logDocumentShareAction] Error:", error);
    return { success: false, error: "Échec de la journalisation" };
  }
}

/**
 * Teste la connexion au serveur SMTP directement via la configuration serveur (.env / settings).
 * Le mot de passe enregistré n'est réutilisé que pour l'hôte ET l'identifiant enregistrés : tester un autre hôte ou un
 * autre identifiant exige de saisir le mot de passe, afin que le secret enregistré ne soit jamais envoyé à un serveur
 * choisi depuis le formulaire (M3).
 */
export async function testSmtpConnectionAction(input?: {
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  smtpSecure?: boolean | number | null;
  smtpFromEmail?: string | null;
}): Promise<ActionResponse<{ verified: boolean }>> {
  try {
    const session = await getSession();
    if (!session || !Permissions.configureSmtp(session.role)) {
      return { success: false, error: "Action réservée à l'administrateur" };
    }

    const { smtp } = getServerEnv();

    const host = input?.smtpHost?.trim() || smtp.host;
    const port = Number(input?.smtpPort || smtp.port || 587);
    const user = input?.smtpUser?.trim() || smtp.user;
    const sameHost = Boolean(host) && host.toLowerCase() === String(smtp.host || "").trim().toLowerCase();
    const sameUser = Boolean(user) && user === String(smtp.user || "").trim();
    if (!input?.smtpPass && smtp.pass && !(sameHost && sameUser)) {
      return {
        success: false,
        error: "Saisissez le mot de passe SMTP : le mot de passe enregistré ne sert qu'à l'hôte et à l'identifiant enregistrés.",
      };
    }
    const pass = input?.smtpPass || smtp.pass;
    const secure = input?.smtpSecure !== undefined ? Boolean(input.smtpSecure) : smtp.secure;

    const parsed = smtpTestSchema.safeParse({
      smtpHost: host,
      smtpPort: port,
      smtpUser: user,
      smtpPass: pass,
      smtpSecure: secure,
    });

    if (!parsed.success) {
      const firstErr =
        Object.values(parsed.error.flatten().fieldErrors)[0]?.[0] ||
        "Paramètres SMTP serveur incomplets";
      return { success: false, error: firstErr };
    }

    const validData = parsed.data;
    await verifySmtpConnection({
      host: validData.smtpHost,
      port: validData.smtpPort,
      secure: Boolean(validData.smtpSecure) || validData.smtpPort === 465,
      user: validData.smtpUser,
      pass: validData.smtpPass,
    });

    return { success: true, data: { verified: true } };
  } catch (error) {
    console.error("[Action testSmtpConnectionAction] Error:", error);
    return {
      success: false,
      error: getErrorMessage(error, "Impossible de se connecter au serveur SMTP"),
    };
  }
}

/**
 * Envoie un document commercial par Email directement depuis l'application (avec PDF A4 attaché)
 * via la configuration SMTP serveur (12-Factor / .env), et journalise l'envoi dans audit_logs.
 */
export async function sendDocumentEmailInAppAction(
  payload: SendDocumentEmailPayload
): Promise<ActionResponse<SendDocumentEmailResult> & { code?: string }> {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: "Session expirée ou non autorisée" };
    }
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.shareDocument(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const parsed = sendDocumentEmailSchema.safeParse(payload);
    if (!parsed.success) {
      const firstErr =
        Object.values(parsed.error.flatten().fieldErrors)[0]?.[0] ||
        "Veuillez vérifier les champs de l'email";
      return { success: false, error: firstErr };
    }

    const valid = parsed.data;
    const { smtp } = getServerEnv();

    if (!smtp.isConfigured) {
      return {
        success: false,
        code: "SMTP_NOT_CONFIGURED",
        error:
          "Le service d'envoi Email (SMTP) n'est pas configuré. Veuillez définir SMTP_HOST, SMTP_USER et SMTP_PASS dans les variables d'environnement serveur (.env.local).",
      };
    }

    const settings = db
      .prepare("SELECT companyName, email FROM settings WHERE id = 1")
      .get() as { companyName?: string; email?: string } | undefined;

    const companyName = settings?.companyName?.trim() || "Facturier";
    const senderEmail = smtp.from || settings?.email?.trim() || smtp.user;
    const commercialEmail = settings?.email?.trim();
    const replyToEmail = commercialEmail && commercialEmail !== senderEmail ? commercialEmail : null;
    const fromHeader = `"${companyName.replace(/"/g, "")}" <${senderEmail}>`;

    const attachments =
      valid.pdfBase64 && valid.pdfBase64.length > 0
        ? [
            {
              filename: valid.pdfFilename || `${valid.documentNumber.replace(/\//g, "_")}.pdf`,
              content: Buffer.from(valid.pdfBase64, "base64"),
              contentType: "application/pdf",
            },
          ]
        : [];

    const mailRes = await sendSmtpMail(
      {
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        user: smtp.user,
        pass: smtp.pass,
      },
      {
        from: fromHeader,
        to: valid.to.trim(),
        cc: valid.cc?.trim() || null,
        replyTo: replyToEmail,
        subject: valid.subject.trim(),
        text: valid.textBody,
        html: valid.htmlBody || null,
        attachments,
      }
    );

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const resolvedUserName = session.name || session.username || "Administrateur";
    const sentAt = new Date().toISOString();

    db.prepare(`
      INSERT INTO audit_logs (id, userId, userName, action, entityType, entityId, details, createdAt, tenant_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      session.userId,
      resolvedUserName,
      "SHARE",
      "DOCUMENT",
      valid.documentNumber,
      `Document ${valid.documentNumber} envoyé par Email SMTP à ${valid.to}${attachments.length ? " (avec PDF A4 joint)" : ""}`,
      sentAt,
      activeTenantId
    );

    return {
      success: true,
      data: {
        messageId: mailRes.messageId,
        sentAt,
        recipient: valid.to.trim(),
      },
    };
  } catch (error) {
    console.error("[Action sendDocumentEmailInAppAction] Error:", error);
    return {
      success: false,
      error: getErrorMessage(error, "Échec de l'envoi de l'email via le serveur SMTP"),
    };
  }
}
