import {
  getGmailTokens,
  getMailMessage,
  getSetting,
  listSentEmails,
  recordSentEmail,
} from "../db.js";
import { gmailConfigured, hasGmailSendScope } from "../google/oauth.js";
import { getMessageReplyContext, sendGmailMessage } from "../google/gmail.js";
import { resolveSmtpConfig, sendSmtpMessage, smtpConfigured, verifySmtp } from "./smtp.js";
import { extractRawAddresses, parseEmailList, stripHeaderInjection } from "./mime.js";

const MAX_RECIPIENTS = 25;

function clientError(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

/**
 * Returns unified outbound + inbound email readiness status for Cooper and HUD.
 */
export function getMailCapabilities() {
  const tokens = getGmailTokens();
  const gmailOauthReady = gmailConfigured();
  const gmailConnected = Boolean(tokens?.refresh_token);
  const gmailCanSend = hasGmailSendScope();
  const smtpReady = smtpConfigured();
  const smtpCfg = resolveSmtpConfig();
  const preferredProvider = getSetting("mail_send_provider") || "auto";

  return {
    canSend: gmailCanSend || smtpReady,
    preferredProvider,
    gmail: {
      configured: gmailOauthReady,
      connected: gmailConnected,
      email: tokens?.email ?? null,
      canSend: gmailCanSend,
      needsReconnectForSend: gmailConnected && !gmailCanSend,
    },
    smtp: {
      configured: smtpReady,
      host: smtpCfg.host || null,
      port: smtpCfg.port || null,
      secure: smtpCfg.secure,
      user: smtpCfg.user || null,
      from: smtpCfg.fromEmail || null,
    },
  };
}

/**
 * Picks active outbound provider cleanly based on configuration and preference.
 */
export function selectSendProvider(explicitProvider) {
  const requested = String(explicitProvider || getSetting("mail_send_provider") || "auto").toLowerCase();
  const caps = getMailCapabilities();

  if (requested === "smtp") {
    if (!caps.smtp.configured) {
      throw clientError("SMTP is selected but not configured. Add SMTP_USER and SMTP_PASS in .env.");
    }
    return "smtp";
  }

  if (requested === "gmail") {
    if (!caps.gmail.canSend) {
      throw clientError(
        caps.gmail.needsReconnectForSend
          ? "Gmail is connected in read-only mode. Reconnect Gmail in Settings to grant send access."
          : "Gmail is not connected with send permission."
      );
    }
    return "gmail";
  }

  // "auto": use whichever sending transport is ready without error.
  if (caps.gmail.canSend) return "gmail";
  if (caps.smtp.configured) return "smtp";

  if (caps.gmail.needsReconnectForSend) {
    throw clientError(
      "Gmail is currently connected in read-only mode and no SMTP fallback is configured. Click 'Reconnect Gmail' in Settings OR set SMTP_USER + SMTP_PASS in .env."
    );
  }
  throw clientError(
    "No outbound email transport configured. Set SMTP_USER + SMTP_PASS in .env (recommended) or connect Gmail in Settings."
  );
}

/**
 * Resolves defaults when replying to an existing synced mail_messages ID.
 */
async function resolveReplyMetadata({ replyToMessageId, to, subject, threadId, inReplyTo, references }) {
  if (!replyToMessageId) return { to, subject, threadId, inReplyTo, references };

  let resolvedTo = to;
  let resolvedSubject = subject;
  let resolvedThreadId = threadId;
  let resolvedInReplyTo = inReplyTo;
  let resolvedRefs = references;

  const cached = getMailMessage(replyToMessageId);
  if (cached) {
    if (!resolvedTo && cached.from_addr) resolvedTo = cached.from_addr;
    if (!resolvedThreadId && cached.thread_id) resolvedThreadId = cached.thread_id;
    if (!resolvedSubject && cached.subject) {
      resolvedSubject = /^re:/i.test(cached.subject) ? cached.subject : `Re: ${cached.subject}`;
    }
  }

  if (getGmailTokens()?.refresh_token) {
    try {
      const meta = await getMessageReplyContext(replyToMessageId);
      if (!resolvedTo && meta.toAddr) resolvedTo = meta.toAddr;
      if (!resolvedThreadId && meta.threadId) resolvedThreadId = meta.threadId;
      if (!resolvedInReplyTo && meta.inReplyTo) resolvedInReplyTo = meta.inReplyTo;
      if (!resolvedRefs && meta.references) resolvedRefs = meta.references;
      if (!resolvedSubject && meta.subject) {
        resolvedSubject = /^re:/i.test(meta.subject) ? meta.subject : `Re: ${meta.subject}`;
      }
    } catch {
      /* best-effort reply header enrichment; cached fields remain intact */
    }
  }

  return {
    to: resolvedTo,
    subject: resolvedSubject,
    threadId: resolvedThreadId,
    inReplyTo: resolvedInReplyTo,
    references: resolvedRefs,
  };
}

/**
 * Validates, routes, sends, and audits an outbound email via Gmail API or SMTP.
 */
export async function sendEmail(input = {}) {
  const replyMeta = await resolveReplyMetadata({
    replyToMessageId: input.replyToMessageId || input.reply_to_message_id,
    to: input.to,
    subject: input.subject,
    threadId: input.threadId || input.thread_id,
    inReplyTo: input.inReplyTo,
    references: input.references,
  });

  const toList = parseEmailList(replyMeta.to, "to");
  if (!toList.length) {
    throw clientError("At least one valid recipient email address (`to`) is required.");
  }

  const ccList = parseEmailList(input.cc, "cc");
  const bccList = parseEmailList(input.bcc, "bcc");
  const totalRecipients = toList.length + ccList.length + bccList.length;
  if (totalRecipients > MAX_RECIPIENTS) {
    throw clientError(`Too many recipients (${totalRecipients}). Maximum ${MAX_RECIPIENTS} per single email.`);
  }

  const subject = stripHeaderInjection(replyMeta.subject || "");
  if (!subject) throw clientError("Email subject is required.");

  const plainBody = String(input.text ?? input.body ?? "").trim();
  const htmlBody = String(input.html ?? "").trim();
  if (!plainBody && !htmlBody) {
    throw clientError("Email body cannot be empty.");
  }

  const provider = selectSendProvider(input.provider);
  const payload = {
    to: toList,
    cc: ccList,
    bcc: bccList,
    subject,
    text: plainBody,
    html: htmlBody,
    replyTo: input.replyTo || input.reply_to,
    threadId: replyMeta.threadId,
    inReplyTo: replyMeta.inReplyTo,
    references: replyMeta.references,
    fromName: input.fromName || input.from_name,
  };

  try {
    const result = provider === "gmail"
      ? await sendGmailMessage(payload)
      : await sendSmtpMessage(payload);

    const logged = recordSentEmail({
      provider: result.provider,
      from_addr: result.from,
      to_addrs: extractRawAddresses(toList),
      cc_addrs: extractRawAddresses(ccList),
      bcc_addrs: extractRawAddresses(bccList),
      subject,
      body_preview: plainBody || htmlBody.replace(/<[^>]+>/g, " "),
      message_id: result.messageId,
      thread_id: result.threadId || null,
      status: "sent",
    });

    return {
      success: true,
      id: logged.id,
      provider: result.provider,
      from: result.from,
      to: extractRawAddresses(toList),
      subject,
      messageId: result.messageId,
      threadId: result.threadId || null,
      message: `Email sent via ${result.provider === "gmail" ? "Gmail" : "SMTP"} to ${extractRawAddresses(toList).join(", ")}.`,
    };
  } catch (err) {
    recordSentEmail({
      provider,
      from_addr: null,
      to_addrs: extractRawAddresses(toList),
      cc_addrs: extractRawAddresses(ccList),
      bcc_addrs: extractRawAddresses(bccList),
      subject,
      body_preview: plainBody || htmlBody,
      status: "failed",
      error: err.message,
    });
    throw err;
  }
}

export { verifySmtp, listSentEmails };
