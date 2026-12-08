import { randomBytes } from "crypto";

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;
const NON_ASCII_RE = /[^\x20-\x7E]/;
const RTL_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

/**
 * Strips CR/LF characters to prevent RFC 2822 header injection.
 */
export function stripHeaderInjection(value) {
  return String(value ?? "").replace(/[\r\n]+/g, " ").trim();
}

/**
 * Splits a comma-separated string or array of recipients into validated mailbox entries.
 * Supports "alice@example.com" and "Alice <alice@example.com>".
 */
export function parseEmailList(input, fieldName = "recipient") {
  if (!input) return [];
  const rawItems = Array.isArray(input)
    ? input
    : String(input).split(/[;,]+/);

  const seen = new Set();
  const out = [];

  for (const raw of rawItems) {
    const cleaned = stripHeaderInjection(raw);
    if (!cleaned) continue;

    const bracketMatch = cleaned.match(/^(.*?)<\s*([^<>]+)\s*>$/);
    const displayName = bracketMatch ? bracketMatch[1].replace(/^["']|["']$/g, "").trim() : "";
    const addr = (bracketMatch ? bracketMatch[2] : cleaned).trim();

    if (!EMAIL_RE.test(addr)) {
      const err = new Error(`Invalid ${fieldName} email address: "${cleaned}"`);
      err.statusCode = 400;
      throw err;
    }

    const key = addr.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    out.push(displayName ? `${encodeMailboxName(displayName)} <${addr}>` : addr);
  }

  return out;
}

/**
 * Extracts raw email addresses only (e.g. for logs or display).
 */
export function extractRawAddresses(list) {
  return (list || []).map((entry) => {
    const m = String(entry).match(/<([^>]+)>/);
    return m ? m[1].trim() : String(entry).trim();
  });
}

/**
 * RFC 2047 UTF-8 Base64 encoding when header text contains non-ASCII characters (e.g. Urdu).
 */
export function encodeMimeWord(text) {
  const clean = stripHeaderInjection(text);
  if (!clean || !NON_ASCII_RE.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

function encodeMailboxName(name) {
  const clean = stripHeaderInjection(name).replace(/"/g, "");
  if (!clean) return "";
  if (NON_ASCII_RE.test(clean)) return encodeMimeWord(clean);
  return `"${clean}"`;
}

export function formatFromHeader(email, displayName) {
  const cleanEmail = stripHeaderInjection(email);
  const cleanName = stripHeaderInjection(displayName);
  if (!cleanEmail) return "";
  if (!cleanName) return cleanEmail;
  return `${encodeMailboxName(cleanName)} <${cleanEmail}>`;
}

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Converts plain text (including Urdu/Arabic RTL paragraphs) into clean HTML.
 */
export function textToHtml(text) {
  const normalized = String(text ?? "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return "";
  const isRtl = RTL_RE.test(normalized);
  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px 0;line-height:1.6;">${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`)
    .join("");
  return `<div${isRtl ? ' dir="rtl"' : ""} style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:14px;color:#111827;">${paragraphs}</div>`;
}

function chunkBase64(text) {
  const b64 = Buffer.from(String(text ?? ""), "utf8").toString("base64");
  return b64.match(/.{1,76}/g)?.join("\r\n") || "";
}

/**
 * Builds a complete RFC 2822 MIME message and returns Gmail-safe base64url encoding.
 */
export function buildRawMimeMessage({
  from,
  to,
  cc = [],
  bcc = [],
  subject,
  text,
  html,
  replyTo,
  inReplyTo,
  references,
}) {
  const boundary = `----=_CooperMail_${randomBytes(12).toString("hex")}`;
  const headers = [];

  if (from) headers.push(`From: ${stripHeaderInjection(from)}`);
  headers.push(`To: ${to.join(", ")}`);
  if (cc.length) headers.push(`Cc: ${cc.join(", ")}`);
  if (bcc.length) headers.push(`Bcc: ${bcc.join(", ")}`);
  headers.push(`Subject: ${encodeMimeWord(subject)}`);
  if (replyTo) headers.push(`Reply-To: ${stripHeaderInjection(replyTo)}`);
  if (inReplyTo) headers.push(`In-Reply-To: ${stripHeaderInjection(inReplyTo)}`);
  if (references) headers.push(`References: ${stripHeaderInjection(references)}`);
  headers.push("MIME-Version: 1.0");
  headers.push(`Date: ${new Date().toUTCString()}`);
  headers.push(`X-Mailer: Cooper-Agentic-OS`);

  const plainBody = String(text ?? "").trim();
  const htmlBody = String(html ?? "").trim() || textToHtml(plainBody);

  let rawMessage = "";
  if (plainBody && htmlBody) {
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
    rawMessage = [
      headers.join("\r\n"),
      "",
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      "Content-Transfer-Encoding: base64",
      "",
      chunkBase64(plainBody),
      `--${boundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      "Content-Transfer-Encoding: base64",
      "",
      chunkBase64(htmlBody),
      `--${boundary}--`,
      "",
    ].join("\r\n");
  } else {
    const isHtml = Boolean(htmlBody && !plainBody);
    headers.push(`Content-Type: ${isHtml ? "text/html" : "text/plain"}; charset="UTF-8"`);
    headers.push("Content-Transfer-Encoding: base64");
    rawMessage = `${headers.join("\r\n")}\r\n\r\n${chunkBase64(isHtml ? htmlBody : plainBody)}\r\n`;
  }

  return Buffer.from(rawMessage, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
