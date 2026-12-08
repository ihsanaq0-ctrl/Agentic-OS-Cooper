import nodemailer from "nodemailer";
import { config } from "../config.js";
import { formatFromHeader, stripHeaderInjection, textToHtml } from "./mime.js";

const DOMAIN_PRESETS = [
  { test: /@(gmail|googlemail)\.com$/i, host: "smtp.gmail.com", port: 465, secure: true },
  { test: /@(outlook|hotmail|live|msn)\.com$/i, host: "smtp-mail.outlook.com", port: 587, secure: false },
  { test: /@zoho\.com$/i, host: "smtp.zoho.com", port: 465, secure: true },
];

/**
 * Resolves effective SMTP host, port, TLS mode, and sender identity from config.
 */
export function resolveSmtpConfig() {
  const user = stripHeaderInjection(config.smtpUser);
  const pass = String(config.smtpPass || "").trim();
  let host = stripHeaderInjection(config.smtpHost);
  let port = Number(config.smtpPort || 0);
  let secure = Boolean(config.smtpSecure);

  if (!host && user) {
    const matched = DOMAIN_PRESETS.find((p) => p.test.test(user));
    if (matched) {
      host = matched.host;
      if (!port) port = matched.port;
      if (process.env.SMTP_SECURE == null || process.env.SMTP_SECURE === "") {
        secure = matched.secure;
      }
    }
  }

  if (!port) port = secure ? 465 : 587;
  const fromEmail = stripHeaderInjection(config.smtpFromEmail || user);
  const fromName = stripHeaderInjection(config.smtpFromName || "Cooper (Agentic OS)");

  return { host, port, secure, user, pass, fromEmail, fromName };
}

export function smtpConfigured() {
  const cfg = resolveSmtpConfig();
  return Boolean(cfg.host && ((cfg.user && cfg.pass) || cfg.fromEmail));
}

function createSmtpTransporter() {
  const cfg = resolveSmtpConfig();
  if (!cfg.host) {
    throw new Error("SMTP not configured — set SMTP_HOST (or Gmail SMTP_USER + SMTP_PASS) in .env");
  }
  if ((cfg.user && !cfg.pass) || (!cfg.user && cfg.pass)) {
    throw new Error("SMTP requires both SMTP_USER and SMTP_PASS when authentication is enabled.");
  }

  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    connectionTimeout: 12000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    ...(cfg.user && cfg.pass ? { auth: { user: cfg.user, pass: cfg.pass } } : {}),
  });
}

function normalizeSmtpError(err) {
  const msg = String(err?.message || err || "Unknown SMTP error");
  if (/Application-specific password required|535-5\.7\.8|Invalid login/i.test(msg)) {
    return "SMTP authentication failed. For Gmail, enable 2-Step Verification and use a 16-character App Password as SMTP_PASS.";
  }
  if (/ECONNREFUSED|ENOTFOUND|ETIMEDOUT/i.test(msg)) {
    return `Could not reach SMTP server (${msg}). Verify SMTP_HOST and SMTP_PORT (465 SSL or 587 STARTTLS).`;
  }
  return `SMTP error: ${msg}`;
}

/**
 * Tests the configured SMTP connection without sending an email.
 */
export async function verifySmtp() {
  const cfg = resolveSmtpConfig();
  if (!smtpConfigured()) {
    return {
      ok: false,
      configured: false,
      error: "SMTP is not configured. Add SMTP_USER and SMTP_PASS (and SMTP_HOST if not Gmail/Outlook/Zoho) to .env.",
    };
  }
  try {
    const transporter = createSmtpTransporter();
    await transporter.verify();
    return {
      ok: true,
      configured: true,
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      user: cfg.user,
      from: cfg.fromEmail,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      host: cfg.host,
      port: cfg.port,
      error: normalizeSmtpError(err),
    };
  }
}

/**
 * Sends an email directly via Nodemailer SMTP transport.
 */
export async function sendSmtpMessage({
  to,
  cc = [],
  bcc = [],
  subject,
  text,
  html,
  replyTo,
  inReplyTo,
  references,
  fromName,
}) {
  const cfg = resolveSmtpConfig();
  const transporter = createSmtpTransporter();
  const senderAddr = cfg.fromEmail || cfg.user;
  if (!senderAddr) {
    throw new Error("SMTP_FROM_EMAIL or SMTP_USER must be set in .env.");
  }

  const plainBody = String(text ?? "").trim();
  const htmlBody = String(html ?? "").trim() || textToHtml(plainBody);

  try {
    const info = await transporter.sendMail({
      from: formatFromHeader(senderAddr, fromName || cfg.fromName),
      to: to.join(", "),
      ...(cc.length ? { cc: cc.join(", ") } : {}),
      ...(bcc.length ? { bcc: bcc.join(", ") } : {}),
      subject: stripHeaderInjection(subject),
      text: plainBody || undefined,
      html: htmlBody || undefined,
      ...(replyTo ? { replyTo: stripHeaderInjection(replyTo) } : {}),
      ...(inReplyTo ? { inReplyTo: stripHeaderInjection(inReplyTo) } : {}),
      ...(references ? { references: stripHeaderInjection(references) } : {}),
    });

    return {
      provider: "smtp",
      from: senderAddr,
      messageId: info.messageId || null,
      accepted: info.accepted || [],
      rejected: info.rejected || [],
    };
  } catch (err) {
    throw new Error(normalizeSmtpError(err));
  }
}

