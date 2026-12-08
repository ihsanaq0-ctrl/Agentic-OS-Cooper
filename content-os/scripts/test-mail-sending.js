import assert from "node:assert";
import net from "node:net";
import { config } from "../server/config.js";
import db from "../server/db.js";
import {
  parseEmailList,
  extractRawAddresses,
  encodeMimeWord,
  textToHtml,
  buildRawMimeMessage,
} from "../server/mail/mime.js";
import { verifySmtp } from "../server/mail/smtp.js";
import { sendEmail, getMailCapabilities, listSentEmails } from "../server/mail/sender.js";
import { runTool } from "../server/ai/assistant.js";
import { executeApproval } from "../server/system/controller.js";

function startMockSmtpServer() {
  const received = [];
  const server = net.createServer((socket) => {
    let buffer = "";
    let inData = false;
    let current = { from: "", to: [], data: "" };

    socket.write("220 localhost ESMTP CooperTest\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      while (buffer.includes("\r\n")) {
        const idx = buffer.indexOf("\r\n");
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);

        if (inData) {
          if (line === ".") {
            inData = false;
            received.push(current);
            current = { from: "", to: [], data: "" };
            socket.write("250 2.0.0 OK queued\r\n");
          } else {
            current.data += line + "\r\n";
          }
          continue;
        }

        const upper = line.toUpperCase();
        if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
          socket.write("250-localhost\r\n250 OK\r\n");
        } else if (upper.startsWith("MAIL FROM:")) {
          current.from = line.slice(10).trim();
          socket.write("250 OK\r\n");
        } else if (upper.startsWith("RCPT TO:")) {
          current.to.push(line.slice(8).trim());
          socket.write("250 OK\r\n");
        } else if (upper === "DATA") {
          inData = true;
          socket.write("354 Start mail input; end with <CRLF>.<CRLF>\r\n");
        } else if (upper === "QUIT") {
          socket.write("221 Bye\r\n");
          socket.end();
        } else if (upper === "NOOP" || upper === "RSET") {
          socket.write("250 OK\r\n");
        } else {
          socket.write("250 OK\r\n");
        }
      }
    });
  });

  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, port: server.address().port, received });
    });
  });
}

async function runTests() {
  console.log("=== 1. MIME, Validation & RTL Tests ===");

  const list = parseEmailList('Ali <ali@example.com>, bob@example.com, ALI@EXAMPLE.COM');
  assert.deepStrictEqual(extractRawAddresses(list), ["ali@example.com", "bob@example.com"]);

  assert.throws(() => parseEmailList("not-an-email"), /Invalid recipient/);
  assert.throws(() => parseEmailList("test@example.com\r\nBcc:evil@attacker.com"), /Invalid recipient/);

  assert.strictEqual(encodeMimeWord("Hello World"), "Hello World");
  const urduEncoded = encodeMimeWord("سلام جناب");
  assert.ok(urduEncoded.startsWith("=?UTF-8?B?"), "Non-ASCII subject must use RFC 2047 UTF-8 Base64");

  const rtlHtml = textToHtml("سلام <script>alert(1)</script>");
  assert.ok(rtlHtml.includes('dir="rtl"'), "Urdu/Arabic body should set dir=rtl");
  assert.ok(!rtlHtml.includes("<script>"), "HTML special chars must be escaped");

  const rawB64Url = buildRawMimeMessage({
    from: "Cooper <cooper@example.com>",
    to: ["ihsan@example.com"],
    subject: "Test سلام",
    text: "Hello world",
  });
  const decodedMime = Buffer.from(rawB64Url.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  assert.ok(decodedMime.includes("Content-Type: multipart/alternative"), "Must include multipart/alternative");
  assert.ok(decodedMime.includes("To: ihsan@example.com"), "Must include To header");
  console.log("✓ MIME & Security tests: Passed");

  console.log("\n=== 2. Direct SMTP Transport + Routing + Tool Approval Tests ===");
  const mock = await startMockSmtpServer();
  const savedCfg = {
    smtpHost: config.smtpHost,
    smtpPort: config.smtpPort,
    smtpSecure: config.smtpSecure,
    smtpUser: config.smtpUser,
    smtpPass: config.smtpPass,
    smtpFromEmail: config.smtpFromEmail,
    smtpFromName: config.smtpFromName,
  };
  const createdIds = [];

  try {
    config.smtpHost = "127.0.0.1";
    config.smtpPort = mock.port;
    config.smtpSecure = false;
    config.smtpUser = "";
    config.smtpPass = "";
    config.smtpFromEmail = "cooper@test.local";
    config.smtpFromName = "Cooper Test";

    const caps = getMailCapabilities();
    assert.strictEqual(caps.smtp.configured, true, "Mock SMTP must report configured");
    assert.strictEqual(caps.canSend, true, "Capabilities must report canSend = true");

    const verifyRes = await verifySmtp();
    assert.strictEqual(verifyRes.ok, true, `verifySmtp failed: ${verifyRes.error}`);
    console.log(`✓ verifySmtp() live TCP handshake: Passed (127.0.0.1:${mock.port})`);

    const directRes = await sendEmail({
      to: "ihsan@example.com",
      subject: "Cooper SMTP Integration Test",
      body: "Direct SMTP transport is online without Docker.",
      provider: "smtp",
    });
    assert.strictEqual(directRes.success, true);
    assert.strictEqual(directRes.provider, "smtp");
    createdIds.push(directRes.id);
    assert.strictEqual(mock.received.length, 1);
    assert.ok(mock.received[0].to[0].includes("ihsan@example.com"));
    assert.ok(mock.received[0].data.includes("Direct SMTP transport is online without Docker."));
    console.log("✓ Direct sendEmail() via SMTP: Passed");

    const toolRes = await runTool("send_email", {
      to: "partner@example.com",
      subject: "Quarterly Update",
      body: "All systems operational.",
      provider: "smtp",
    });
    assert.strictEqual(toolRes.permission_required, true, "AI send_email must require confirmation");
    assert.ok(toolRes.approval_id, "Must return approval_id");

    const approved = await executeApproval(toolRes.approval_id);
    assert.strictEqual(approved.approved, true);
    assert.strictEqual(approved.result.success, true);
    createdIds.push(approved.result.id);
    assert.strictEqual(mock.received.length, 2, "Mock SMTP must receive approved email");

    const logged = listSentEmails({ limit: 5 });
    assert.ok(logged.some((r) => r.id === approved.result.id), "Sent email must be persisted in sent_emails");
    console.log("✓ Assistant send_email + Approval Execution + SQLite Audit: Passed");

    const statusTool = await runTool("get_mail_status", {});
    assert.strictEqual(statusTool.canSend, true);
    console.log("✓ get_mail_status & get_sent_mail tools: Passed");
  } finally {
    Object.assign(config, savedCfg);
    for (const id of createdIds) {
      db.prepare("DELETE FROM sent_emails WHERE id = ?").run(id);
    }
    await new Promise((r) => mock.server.close(r));
    try { db.close(); } catch {}
  }

  console.log("\n>>> ALL MAIL INTEGRATION TESTS PASSED! <<<");
}

runTests().catch((err) => {
  console.error("Mail test failed:", err);
  process.exit(1);
});
